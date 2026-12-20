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
import java.util.Queue;

public final class TopologicalSorter {

    public List<Unit> sort(Flowsheet flowsheet) {
        new FlowsheetValidator().validate(flowsheet);

        Map<String, Unit> unitsById = new HashMap<>();
        Map<String, List<String>> downstream = new HashMap<>();
        Map<String, Integer> inDegree = new HashMap<>();

        for (Unit unit : flowsheet.units()) {
            unitsById.put(unit.id(), unit);
            downstream.put(unit.id(), new ArrayList<>());
            inDegree.put(unit.id(), 0);
        }

        for (ProcessStream stream : flowsheet.streams()) {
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
            List<String> unprocessed = flowsheet.units().stream()
                    .map(Unit::id)
                    .filter(id -> inDegree.get(id) > 0)
                    .toList();

            throw new IllegalArgumentException(
                    "Flowsheet contains a cycle or dependency loop; unprocessed units: "
                            + unprocessed
            );
        }

        return List.copyOf(order);
    }
}