package com.example.flowsheet.solver.validation;

import com.example.flowsheet.solver.model.Component;
import com.example.flowsheet.solver.model.Flowsheet;
import com.example.flowsheet.solver.model.ProcessStream;
import com.example.flowsheet.solver.model.Unit;
import com.example.flowsheet.solver.model.UnitType;

import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

public final class FlowsheetValidator {

    private static final double FRACTION_TOLERANCE = 1e-9;

    /**
     * Validates structure, ports, and unit parameters. Directed cycles are
     * permitted; the solver handles recycle loops using tear streams.
     */
    public void validate(Flowsheet flowsheet) {
        validateInternal(flowsheet);
    }

    /**
     * Explicit solver validation entry point retained for existing callers.
     * It applies the same structural and parameter checks as {@link #validate}.
     */
    public void validateForSolver(Flowsheet flowsheet) {
        validateInternal(flowsheet);
    }

    private void validateInternal(Flowsheet flowsheet) {
        if (flowsheet == null) {
            throw new IllegalArgumentException("Flowsheet must not be null");
        }

        validateCollections(flowsheet);

        validateIds(
                "component",
                flowsheet.components().stream().map(Component::id).toList()
        );
        validateIds(
                "unit",
                flowsheet.units().stream().map(Unit::id).toList()
        );
        validateIds(
                "stream",
                flowsheet.streams().stream().map(ProcessStream::id).toList()
        );

        Set<String> unitIds = new HashSet<>();
        for (Unit unit : flowsheet.units()) {
            unitIds.add(unit.id());
        }

        for (ProcessStream stream : flowsheet.streams()) {
            if (!unitIds.contains(stream.fromUnitId())) {
                throw new IllegalArgumentException(
                        "Stream " + stream.id()
                                + " references unknown source unit: " + stream.fromUnitId()
                );
            }
            if (!unitIds.contains(stream.toUnitId())) {
                throw new IllegalArgumentException(
                        "Stream " + stream.id()
                                + " references unknown destination unit: " + stream.toUnitId()
                );
            }
        }

        validatePortCounts(flowsheet);
        validateUnitParameters(flowsheet);
    }

    private void validateCollections(Flowsheet flowsheet) {
        if (flowsheet.components() == null) {
            throw new IllegalArgumentException("Flowsheet components must not be null");
        }
        if (flowsheet.units() == null) {
            throw new IllegalArgumentException("Flowsheet units must not be null");
        }
        if (flowsheet.streams() == null) {
            throw new IllegalArgumentException("Flowsheet streams must not be null");
        }
        if (flowsheet.components().isEmpty()) {
            throw new IllegalArgumentException(
                    "Flowsheet must contain at least one component"
            );
        }

        for (Component component : flowsheet.components()) {
            if (component == null) {
                throw new IllegalArgumentException("Component must not be null");
            }
        }
        for (Unit unit : flowsheet.units()) {
            if (unit == null) {
                throw new IllegalArgumentException("Unit must not be null");
            }
        }
        for (ProcessStream stream : flowsheet.streams()) {
            if (stream == null) {
                throw new IllegalArgumentException("Stream must not be null");
            }
        }
    }

    private void validateIds(String entity, List<String> ids) {
        Set<String> seen = new HashSet<>();

        for (String id : ids) {
            if (id == null || id.isBlank()) {
                throw new IllegalArgumentException(entity + " ID must not be blank");
            }
            if (!seen.add(id)) {
                throw new IllegalArgumentException("Duplicate " + entity + " ID: " + id);
            }
        }
    }

    private void validatePortCounts(Flowsheet flowsheet) {
        Map<String, Integer> incoming = new HashMap<>();
        Map<String, Integer> outgoing = new HashMap<>();

        for (Unit unit : flowsheet.units()) {
            if (unit.type() == null) {
                throw new IllegalArgumentException("Unit " + unit.id() + " has no type");
            }
            incoming.put(unit.id(), 0);
            outgoing.put(unit.id(), 0);
        }

        for (ProcessStream stream : flowsheet.streams()) {
            incoming.merge(stream.toUnitId(), 1, Integer::sum);
            outgoing.merge(stream.fromUnitId(), 1, Integer::sum);
        }

        for (Unit unit : flowsheet.units()) {
            int in = incoming.get(unit.id());
            int out = outgoing.get(unit.id());

            boolean valid = switch (unit.type()) {
                case FEED -> in == 0 && out == 1;
                case MIXER -> in >= 2 && out == 1;
                case SPLITTER, SEPARATOR -> in == 1 && out >= 2;
                case REACTOR -> in == 1 && out == 1;
                case PRODUCT -> in == 1 && out == 0;
            };

            if (!valid) {
                String expected = switch (unit.type()) {
                    case FEED -> "0 incoming and 1 outgoing";
                    case MIXER -> "at least 2 incoming and exactly 1 outgoing";
                    case SPLITTER, SEPARATOR -> "exactly 1 incoming and at least 2 outgoing";
                    case REACTOR -> "exactly 1 incoming and 1 outgoing";
                    case PRODUCT -> "exactly 1 incoming and 0 outgoing";
                };

                throw new IllegalArgumentException(
                        "Unit " + unit.id() + " (" + unit.type() + ") expects "
                                + expected + "; got " + in + " incoming and "
                                + out + " outgoing streams"
                );
            }
        }
    }

    private void validateUnitParameters(Flowsheet flowsheet) {
        Set<String> componentIds = new HashSet<>();
        for (Component component : flowsheet.components()) {
            componentIds.add(component.id());
        }

        for (Unit unit : flowsheet.units()) {
            if (unit.type() == null) {
                throw new IllegalArgumentException("Unit " + unit.id() + " has no type");
            }

            Map<?, ?> params = unit.params() == null ? Map.of() : unit.params();
            Set<String> allowedParameters = allowedParameters(unit.type());

            for (Object key : params.keySet()) {
                if (!(key instanceof String parameterName)
                        || !allowedParameters.contains(parameterName)) {
                    throw new IllegalArgumentException(
                            "Unit " + unit.id() + " (" + unit.type()
                                    + ") has unknown parameter: " + key
                    );
                }
            }

            switch (unit.type()) {
                case FEED -> validateFeedParameters(
                        unit,
                        params,
                        flowsheet.components().size()
                );
                case SPLITTER -> validateSplitterParameters(
                        unit,
                        params,
                        outgoingStreamIds(flowsheet, unit.id())
                );
                case SEPARATOR -> validateSeparatorParameters(
                        unit,
                        params,
                        outgoingStreamIds(flowsheet, unit.id()),
                        flowsheet.components()
                );
                case REACTOR -> validateReactorParameters(
                        unit,
                        params,
                        flowsheet.components(),
                        componentIds
                );
                case MIXER -> {
                    // Mixers do not have parameters.
                }
                case PRODUCT -> validateProductParameters(unit, params);
            }
        }
    }

    private Set<String> allowedParameters(UnitType type) {
        return switch (type) {
            case FEED -> Set.of("totalFlow", "moleFractions");
            case MIXER -> Set.of();
            case SPLITTER -> Set.of("splitFractions");
            case SEPARATOR -> Set.of("componentRecoveryByOutlet");
            case REACTOR -> Set.of(
                    "basisComponent",
                    "stoichiometry",
                    "conversion"
            );
            case PRODUCT -> Set.of("label");
        };
    }

    private void validateFeedParameters(
            Unit unit,
            Map<?, ?> params,
            int componentCount
    ) {
        String flowError =
                "Feed " + unit.id() + " total flow must be finite and positive";
        double totalFlow = requireFiniteNumber(params.get("totalFlow"), flowError);

        if (totalFlow <= 0.0) {
            throw new IllegalArgumentException(flowError);
        }

        Object fractionsValue = params.get("moleFractions");
        if (!(fractionsValue instanceof List<?> fractions)
                || fractions.size() != componentCount) {
            throw new IllegalArgumentException(
                    "Feed " + unit.id() + " must have one mole fraction per component"
            );
        }

        double sum = 0.0;
        for (Object value : fractions) {
            double fraction = requireFiniteNumber(
                    value,
                    "Feed " + unit.id()
                            + " mole fractions must be finite and non-negative"
            );

            if (fraction < 0.0) {
                throw new IllegalArgumentException(
                        "Feed " + unit.id()
                                + " mole fractions must be finite and non-negative"
                );
            }

            sum += fraction;
        }

        if (Math.abs(sum - 1.0) > FRACTION_TOLERANCE) {
            throw new IllegalArgumentException(
                    "Feed " + unit.id() + " mole fractions must sum to 1"
            );
        }
    }

    private void validateSplitterParameters(
            Unit unit,
            Map<?, ?> params,
            List<String> outputStreamIds
    ) {
        Object splitFractionsValue = params.get("splitFractions");
        if (!(splitFractionsValue instanceof Map<?, ?> splitFractions)
                || !hasExactlyKeys(splitFractions, outputStreamIds)) {
            throw new IllegalArgumentException(
                    "Splitter " + unit.id()
                            + " needs one split fraction for each outlet stream"
            );
        }

        double sum = 0.0;
        for (String streamId : outputStreamIds) {
            double fraction = requireFiniteNumber(
                    splitFractions.get(streamId),
                    "Splitter " + unit.id()
                            + " fractions must be finite values from 0 to 1"
            );

            if (fraction < 0.0 || fraction > 1.0) {
                throw new IllegalArgumentException(
                        "Splitter " + unit.id()
                                + " fractions must be finite values from 0 to 1"
                );
            }

            sum += fraction;
        }

        if (Math.abs(sum - 1.0) > FRACTION_TOLERANCE) {
            throw new IllegalArgumentException(
                    "Splitter " + unit.id() + " fractions must sum to 1"
            );
        }
    }

    private void validateSeparatorParameters(
            Unit unit,
            Map<?, ?> params,
            List<String> outputStreamIds,
            List<Component> components
    ) {
        Object recoveryValue = params.get("componentRecoveryByOutlet");
        if (!(recoveryValue instanceof Map<?, ?> recoveryByOutlet)
                || !hasExactlyKeys(recoveryByOutlet, outputStreamIds)) {
            throw new IllegalArgumentException(
                    "Separator " + unit.id()
                            + " needs recovery data for each outlet stream"
            );
        }

        double[] recoverySums = new double[components.size()];

        for (String streamId : outputStreamIds) {
            Object vectorValue = recoveryByOutlet.get(streamId);
            if (!(vectorValue instanceof List<?> recoveries)
                    || recoveries.size() != components.size()) {
                throw new IllegalArgumentException(
                        "Recovery vector for " + streamId + " must contain "
                                + components.size() + " values"
                );
            }

            for (int componentIndex = 0;
                 componentIndex < components.size();
                 componentIndex++) {
                double recovery = requireFiniteNumber(
                        recoveries.get(componentIndex),
                        "Separator recoveries must be finite values from 0 to 1"
                );

                if (recovery < 0.0 || recovery > 1.0) {
                    throw new IllegalArgumentException(
                            "Separator recoveries must be finite values from 0 to 1"
                    );
                }

                recoverySums[componentIndex] += recovery;
            }
        }

        for (int componentIndex = 0;
             componentIndex < components.size();
             componentIndex++) {
            if (Math.abs(recoverySums[componentIndex] - 1.0)
                    > FRACTION_TOLERANCE) {
                throw new IllegalArgumentException(
                        "Separator recoveries for component "
                                + components.get(componentIndex).id()
                                + " must sum to 1"
                );
            }
        }
    }

    private void validateReactorParameters(
            Unit unit,
            Map<?, ?> params,
            List<Component> components,
            Set<String> componentIds
    ) {
        Object basisValue = params.get("basisComponent");
        if (!(basisValue instanceof String basisComponent)
                || !componentIds.contains(basisComponent)) {
            throw new IllegalArgumentException(
                    "Reactor " + unit.id() + " must select a valid basis component"
            );
        }

        Object stoichiometryValue = params.get("stoichiometry");
        if (!(stoichiometryValue instanceof List<?> stoichiometry)
                || stoichiometry.size() != components.size()) {
            throw new IllegalArgumentException(
                    "Reactor " + unit.id()
                            + " must have one stoichiometric coefficient per component"
            );
        }

        int basisIndex = -1;
        for (int i = 0; i < components.size(); i++) {
            if (components.get(i).id().equals(basisComponent)) {
                basisIndex = i;
                break;
            }
        }

        double basisCoefficient = 0.0;
        for (int i = 0; i < stoichiometry.size(); i++) {
            double coefficient = requireFiniteNumber(
                    stoichiometry.get(i),
                    "Reactor " + unit.id()
                            + " stoichiometric coefficients must be finite numbers"
            );

            if (i == basisIndex) {
                basisCoefficient = coefficient;
            }
        }

        if (basisCoefficient >= 0.0) {
            throw new IllegalArgumentException(
                    "Reactor " + unit.id()
                            + " basis component must have a negative coefficient"
            );
        }

        String conversionError =
                "Reactor " + unit.id() + " conversion must be between 0 and 1";
        double conversion = requireFiniteNumber(
                params.get("conversion"),
                conversionError
        );

        if (conversion < 0.0 || conversion > 1.0) {
            throw new IllegalArgumentException(conversionError);
        }
    }

    private void validateProductParameters(Unit unit, Map<?, ?> params) {
        if (!params.containsKey("label")) {
            return;
        }

        Object label = params.get("label");
        if (!(label instanceof String text) || text.isBlank()) {
            throw new IllegalArgumentException(
                    "Product " + unit.id() + " label must not be blank"
            );
        }
    }

    private List<String> outgoingStreamIds(Flowsheet flowsheet, String unitId) {
        return flowsheet.streams().stream()
                .filter(stream -> unitId.equals(stream.fromUnitId()))
                .map(ProcessStream::id)
                .toList();
    }

    private boolean hasExactlyKeys(Map<?, ?> candidate, List<String> expectedKeys) {
        if (candidate.size() != expectedKeys.size()) {
            return false;
        }

        for (String key : expectedKeys) {
            if (!candidate.containsKey(key)) {
                return false;
            }
        }

        return true;
    }

    private double requireFiniteNumber(Object value, String errorMessage) {
        if (!(value instanceof Number number)
                || !Double.isFinite(number.doubleValue())) {
            throw new IllegalArgumentException(errorMessage);
        }

        return number.doubleValue();
    }
}
