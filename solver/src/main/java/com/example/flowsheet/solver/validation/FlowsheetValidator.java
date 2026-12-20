package com.example.flowsheet.solver.validation;

import com.example.flowsheet.solver.model.Component;
import com.example.flowsheet.solver.model.Flowsheet;
import com.example.flowsheet.solver.model.ProcessStream;
import com.example.flowsheet.solver.model.Unit;
import com.example.flowsheet.solver.model.UnitType;
import java.util.HashMap;
import java.util.Map;


import java.util.HashSet;
import java.util.List;
import java.util.Set;

public final class FlowsheetValidator {

    public void validate(Flowsheet flowsheet) {
        if (flowsheet == null) {
            throw new IllegalArgumentException("Flowsheet must not be null");
        }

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
}