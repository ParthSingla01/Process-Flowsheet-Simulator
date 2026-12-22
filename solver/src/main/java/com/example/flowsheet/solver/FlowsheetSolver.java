package com.example.flowsheet.solver;

import com.example.flowsheet.solver.graph.TopologicalSorter;
import com.example.flowsheet.solver.model.Flowsheet;
import com.example.flowsheet.solver.model.ProcessStream;
import com.example.flowsheet.solver.model.StreamState;
import com.example.flowsheet.solver.model.Unit;
import com.example.flowsheet.solver.unit.FeedModel;
import com.example.flowsheet.solver.unit.MixerModel;
import com.example.flowsheet.solver.unit.ReactorModel;
import com.example.flowsheet.solver.unit.SeparatorModel;
import com.example.flowsheet.solver.unit.SplitterModel;

import java.util.ArrayList;
import java.util.Collections;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;

public final class FlowsheetSolver {

    private static final int MAX_RECYCLE_ITERATIONS = 1_000;
    private static final double RECYCLE_RELATIVE_TOLERANCE = 1e-10;

    private final TopologicalSorter topologicalSorter = new TopologicalSorter();
    private final SplitterModel splitterModel = new SplitterModel();
    private final FeedModel feedModel = new FeedModel();
    private final MixerModel mixerModel = new MixerModel();
    private final ReactorModel reactorModel = new ReactorModel();
    private final SeparatorModel separatorModel = new SeparatorModel();

    public Map<String, StreamState> solve(Flowsheet flowsheet) {
        Optional<List<Unit>> acyclicOrder = topologicalSorter.trySort(flowsheet);

        if (acyclicOrder.isPresent()) {
            return solveInOrder(flowsheet, acyclicOrder.get(), Map.of());
        }

        return solveWithRecycle(flowsheet);
    }

    private Map<String, StreamState> solveWithRecycle(Flowsheet flowsheet) {
        List<String> tearStreamIds =
                topologicalSorter.findTearStreamIds(flowsheet);

        if (tearStreamIds.isEmpty()) {
            throw new IllegalStateException(
                    "Flowsheet is cyclic, but no tear streams were identified"
            );
        }

        Set<String> tearStreamIdSet = new HashSet<>(tearStreamIds);
        List<Unit> order = topologicalSorter.sortIgnoringStreams(
                flowsheet,
                tearStreamIdSet
        );

        StreamState zeroGuess = new StreamState(
                Collections.nCopies(flowsheet.components().size(), 0.0)
        );

        Map<String, StreamState> guesses = new HashMap<>();
        for (String tearStreamId : tearStreamIds) {
            guesses.put(tearStreamId, zeroGuess);
        }

        double residual = Double.POSITIVE_INFINITY;

        for (int iteration = 1; iteration <= MAX_RECYCLE_ITERATIONS; iteration++) {
            Map<String, StreamState> calculatedStates =
                    solveInOrder(flowsheet, order, guesses);

            residual = maximumRelativeResidual(
                    tearStreamIds,
                    guesses,
                    calculatedStates
            );

            if (residual <= RECYCLE_RELATIVE_TOLERANCE) {
                return calculatedStates;
            }

            Map<String, StreamState> nextGuesses = new HashMap<>();
            for (String tearStreamId : tearStreamIds) {
                StreamState calculated = calculatedStates.get(tearStreamId);
                if (calculated == null) {
                    throw new IllegalStateException(
                            "No calculated state for tear stream " + tearStreamId
                    );
                }
                nextGuesses.put(tearStreamId, calculated);
            }
            guesses = nextGuesses;
        }

        throw new RecycleConvergenceException(
                MAX_RECYCLE_ITERATIONS,
                residual
        );
    }

    private double maximumRelativeResidual(
            List<String> tearStreamIds,
            Map<String, StreamState> previousGuesses,
            Map<String, StreamState> calculatedStates
    ) {
        double maximumResidual = 0.0;

        for (String streamId : tearStreamIds) {
            StreamState previous = previousGuesses.get(streamId);
            StreamState calculated = calculatedStates.get(streamId);

            if (previous == null || calculated == null) {
                throw new IllegalStateException(
                        "Missing state while checking tear stream " + streamId
                );
            }

            List<Double> previousFlows = previous.componentMolarFlows();
            List<Double> calculatedFlows = calculated.componentMolarFlows();

            if (previousFlows.size() != calculatedFlows.size()) {
                throw new IllegalStateException(
                        "Component count changed for tear stream " + streamId
                );
            }

            for (int i = 0; i < previousFlows.size(); i++) {
                double previousFlow = previousFlows.get(i);
                double calculatedFlow = calculatedFlows.get(i);
                double scale = Math.max(
                        1.0,
                        Math.max(Math.abs(previousFlow), Math.abs(calculatedFlow))
                );
                double relativeResidual =
                        Math.abs(calculatedFlow - previousFlow) / scale;

                maximumResidual = Math.max(maximumResidual, relativeResidual);
            }
        }

        return maximumResidual;
    }

    private Map<String, StreamState> solveInOrder(
            Flowsheet flowsheet,
            List<Unit> order,
            Map<String, StreamState> initialStreamStates
    ) {
        Map<String, List<ProcessStream>> incoming = new HashMap<>();
        Map<String, List<ProcessStream>> outgoing = new HashMap<>();

        for (Unit unit : flowsheet.units()) {
            incoming.put(unit.id(), new ArrayList<>());
            outgoing.put(unit.id(), new ArrayList<>());
        }

        for (ProcessStream stream : flowsheet.streams()) {
            outgoing.get(stream.fromUnitId()).add(stream);
            incoming.get(stream.toUnitId()).add(stream);
        }

        Map<String, StreamState> states = new HashMap<>(initialStreamStates);

        for (Unit unit : order) {
            switch (unit.type()) {
                case FEED -> {
                    StreamState state = feedModel.calculate(
                            numberParam(unit, "totalFlow"),
                            numberListParam(unit, "moleFractions")
                    );
                    states.put(outgoing.get(unit.id()).get(0).id(), state);
                }
                case MIXER -> {
                    List<StreamState> inletStates = incoming.get(unit.id()).stream()
                            .map(stream -> requiredState(states, stream))
                            .toList();

                    StreamState state = mixerModel.calculate(inletStates);
                    states.put(outgoing.get(unit.id()).get(0).id(), state);
                }
                case SPLITTER -> {
                    StreamState inlet = requiredState(
                            states,
                            incoming.get(unit.id()).get(0)
                    );

                    Map<String, StreamState> splitOutputs = splitterModel.calculate(
                            inlet,
                            numberMapParam(unit, "splitFractions")
                    );

                    List<ProcessStream> unitOutputs = outgoing.get(unit.id());

                    for (ProcessStream stream : unitOutputs) {
                        StreamState state = splitOutputs.get(stream.id());
                        if (state == null) {
                            throw new IllegalArgumentException(
                                    "Splitter " + unit.id()
                                            + " has no split fraction for output stream "
                                            + stream.id()
                            );
                        }
                        states.put(stream.id(), state);
                    }

                    if (splitOutputs.size() != unitOutputs.size()) {
                        throw new IllegalArgumentException(
                                "Splitter " + unit.id()
                                        + " has split fractions for unknown output streams"
                        );
                    }
                }
                case REACTOR -> {
                    StreamState inlet = requiredState(
                            states,
                            incoming.get(unit.id()).get(0)
                    );

                    String basisComponentId = stringParam(unit, "basisComponent");
                    int basisIndex = componentIndex(
                            flowsheet,
                            unit,
                            basisComponentId
                    );

                    StreamState state = reactorModel.calculate(
                            inlet,
                            numberListParam(unit, "stoichiometry"),
                            basisIndex,
                            numberParam(unit, "conversion")
                    );

                    states.put(outgoing.get(unit.id()).get(0).id(), state);
                }
                case SEPARATOR -> {
                    StreamState inlet = requiredState(
                            states,
                            incoming.get(unit.id()).get(0)
                    );

                    Map<String, StreamState> separatorOutputs =
                            separatorModel.calculate(
                                    inlet,
                                    numberListMapParam(
                                            unit,
                                            "componentRecoveryByOutlet"
                                    )
                            );

                    List<ProcessStream> unitOutputs = outgoing.get(unit.id());

                    for (ProcessStream stream : unitOutputs) {
                        StreamState state = separatorOutputs.get(stream.id());
                        if (state == null) {
                            throw new IllegalArgumentException(
                                    "Separator " + unit.id()
                                            + " has no recovery data for output stream "
                                            + stream.id()
                            );
                        }
                        states.put(stream.id(), state);
                    }

                    if (separatorOutputs.size() != unitOutputs.size()) {
                        throw new IllegalArgumentException(
                                "Separator " + unit.id()
                                        + " has recovery data for unknown output streams"
                        );
                    }
                }
                case PRODUCT -> {
                    // A product is a terminal sink; it has no calculated outlet.
                }
                default -> throw new UnsupportedOperationException(
                        "Solver does not yet support unit type: " + unit.type()
                );
            }
        }

        return Map.copyOf(states);
    }

    private Map<String, Double> numberMapParam(Unit unit, String name) {
        Object value = unit.params().get(name);
        if (!(value instanceof Map<?, ?> values)) {
            throw new IllegalArgumentException(
                    "Unit " + unit.id() + " requires map parameter: " + name
            );
        }

        Map<String, Double> numbers = new HashMap<>();

        for (Map.Entry<?, ?> entry : values.entrySet()) {
            if (!(entry.getKey() instanceof String key)
                    || !(entry.getValue() instanceof Number number)) {
                throw new IllegalArgumentException(
                        "Unit " + unit.id() + " parameter " + name
                                + " must map stream IDs to numbers"
                );
            }
            numbers.put(key, number.doubleValue());
        }

        return numbers;
    }

    private String stringParam(Unit unit, String name) {
        Object value = unit.params().get(name);
        if (!(value instanceof String text) || text.isBlank()) {
            throw new IllegalArgumentException(
                    "Unit " + unit.id() + " requires text parameter: " + name
            );
        }
        return text;
    }

    private int componentIndex(
            Flowsheet flowsheet,
            Unit unit,
            String componentId
    ) {
        for (int i = 0; i < flowsheet.components().size(); i++) {
            if (flowsheet.components().get(i).id().equals(componentId)) {
                return i;
            }
        }

        throw new IllegalArgumentException(
                "Unit " + unit.id() + " references unknown basis component: "
                        + componentId
        );
    }

    private Map<String, List<Double>> numberListMapParam(Unit unit, String name) {
        Object value = unit.params().get(name);
        if (!(value instanceof Map<?, ?> values)) {
            throw new IllegalArgumentException(
                    "Unit " + unit.id() + " requires map parameter: " + name
            );
        }

        Map<String, List<Double>> result = new HashMap<>();

        for (Map.Entry<?, ?> entry : values.entrySet()) {
            if (!(entry.getKey() instanceof String key)
                    || !(entry.getValue() instanceof List<?> items)) {
                throw new IllegalArgumentException(
                        "Unit " + unit.id() + " parameter " + name
                                + " must map stream IDs to number lists"
                );
            }

            List<Double> numbers = new ArrayList<>();
            for (Object item : items) {
                if (!(item instanceof Number number)) {
                    throw new IllegalArgumentException(
                            "Unit " + unit.id() + " parameter " + name
                                    + " must contain only numbers"
                    );
                }
                numbers.add(number.doubleValue());
            }

            result.put(key, numbers);
        }

        return result;
    }

    private double numberParam(Unit unit, String name) {
        Object value = unit.params().get(name);
        if (!(value instanceof Number number)) {
            throw new IllegalArgumentException(
                    "Unit " + unit.id() + " requires numeric parameter: " + name
            );
        }
        return number.doubleValue();
    }

    private List<Double> numberListParam(Unit unit, String name) {
        Object value = unit.params().get(name);
        if (!(value instanceof List<?> values)) {
            throw new IllegalArgumentException(
                    "Unit " + unit.id() + " requires list parameter: " + name
            );
        }

        List<Double> numbers = new ArrayList<>();
        for (Object item : values) {
            if (!(item instanceof Number number)) {
                throw new IllegalArgumentException(
                        "Unit " + unit.id() + " parameter " + name
                                + " must contain only numbers"
                );
            }
            numbers.add(number.doubleValue());
        }
        return numbers;
    }

    private StreamState requiredState(
            Map<String, StreamState> states,
            ProcessStream stream
    ) {
        StreamState state = states.get(stream.id());
        if (state == null) {
            throw new IllegalStateException(
                    "No calculated state for inlet stream " + stream.id()
            );
        }
        return state;
    }
}
