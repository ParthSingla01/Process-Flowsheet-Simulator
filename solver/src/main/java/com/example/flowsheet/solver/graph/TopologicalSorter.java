package com.example.flowsheet.solver.graph;

import com.example.flowsheet.solver.model.Flowsheet;
import com.example.flowsheet.solver.model.ProcessStream;
import com.example.flowsheet.solver.model.Unit;
import com.example.flowsheet.solver.validation.FlowsheetValidator;

import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Queue;
import java.util.Set;

public final class TopologicalSorter {

    private final FlowsheetValidator validator = new FlowsheetValidator();

    public List<Unit> sort(Flowsheet flowsheet) {
        return trySort(flowsheet).orElseThrow(
                () -> new IllegalArgumentException(
                        "Flowsheet contains a cycle or dependency loop"
                )
        );
    }

    /**
     * Returns an empty Optional when the graph is cyclic.
     */
    public Optional<List<Unit>> trySort(Flowsheet flowsheet) {
        return trySortIgnoringStreams(flowsheet, Set.of());
    }

    /**
     * Sorts the graph after excluding specified streams. The original flowsheet
     * is still fully validated, including its port counts and parameters.
     */
    public List<Unit> sortIgnoringStreams(
            Flowsheet flowsheet,
            Set<String> ignoredStreamIds
    ) {
        return trySortIgnoringStreams(flowsheet, ignoredStreamIds)
                .orElseThrow(
                        () -> new IllegalArgumentException(
                                "Ignoring the selected tear streams did not break all cycles"
                        )
                );
    }

    /**
     * Selects DFS back-edge streams as tear streams. Removing these edges makes
     * the remaining graph acyclic.
     */
    public List<String> findTearStreamIds(Flowsheet flowsheet) {
        validator.validateForSolver(flowsheet);

        Map<String, List<ProcessStream>> outgoingStreams = new HashMap<>();
        for (Unit unit : flowsheet.units()) {
            outgoingStreams.put(unit.id(), new ArrayList<>());
        }
        for (ProcessStream stream : flowsheet.streams()) {
            outgoingStreams.get(stream.fromUnitId()).add(stream);
        }

        Map<String, Integer> visitState = new HashMap<>();
        List<String> tearStreamIds = new ArrayList<>();

        for (Unit unit : flowsheet.units()) {
            if (!visitState.containsKey(unit.id())) {
                findTearsFrom(
                        unit.id(),
                        outgoingStreams,
                        visitState,
                        tearStreamIds
                );
            }
        }

        return List.copyOf(tearStreamIds);
    }

    private Optional<List<Unit>> trySortIgnoringStreams(
            Flowsheet flowsheet,
            Set<String> ignoredStreamIds
    ) {
        if (ignoredStreamIds == null) {
            throw new IllegalArgumentException("Ignored stream IDs must not be null");
        }

        validator.validateForSolver(flowsheet);

        Map<String, Unit> unitsById = new HashMap<>();
        Map<String, List<String>> downstream = new HashMap<>();
        Map<String, Integer> inDegree = new HashMap<>();

        for (Unit unit : flowsheet.units()) {
            unitsById.put(unit.id(), unit);
            downstream.put(unit.id(), new ArrayList<>());
            inDegree.put(unit.id(), 0);
        }

        for (ProcessStream stream : flowsheet.streams()) {
            if (ignoredStreamIds.contains(stream.id())) {
                continue;
            }

            downstream.get(stream.fromUnitId()).add(stream.toUnitId());
            inDegree.merge(stream.toUnitId(), 1, Integer::sum);
        }

        Queue<String> ready = new ArrayDeque<>();
        for (Unit unit : flowsheet.units()) {
            if (inDegree.get(unit.id()) == 0) {
                ready.add(unit.id());
            }
        }

        List<Unit> order = new ArrayList<>();
        while (!ready.isEmpty()) {
            String current = ready.remove();
            order.add(unitsById.get(current));

            for (String next : downstream.get(current)) {
                int remaining = inDegree.merge(next, -1, Integer::sum);
                if (remaining == 0) {
                    ready.add(next);
                }
            }
        }

        if (order.size() != flowsheet.units().size()) {
            return Optional.empty();
        }

        return Optional.of(List.copyOf(order));
    }

    private void findTearsFrom(
            String unitId,
            Map<String, List<ProcessStream>> outgoingStreams,
            Map<String, Integer> visitState,
            List<String> tearStreamIds
    ) {
        visitState.put(unitId, 1);

        for (ProcessStream stream : outgoingStreams.get(unitId)) {
            String nextUnitId = stream.toUnitId();
            Integer nextState = visitState.get(nextUnitId);

            if (nextState != null && nextState == 1) {
                tearStreamIds.add(stream.id());
            } else if (nextState == null) {
                findTearsFrom(
                        nextUnitId,
                        outgoingStreams,
                        visitState,
                        tearStreamIds
                );
            }
        }

        visitState.put(unitId, 2);
    }
}