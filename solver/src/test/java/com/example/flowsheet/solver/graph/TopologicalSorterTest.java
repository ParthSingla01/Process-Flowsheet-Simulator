package com.example.flowsheet.solver.graph;

import com.example.flowsheet.solver.model.Component;
import com.example.flowsheet.solver.model.Flowsheet;
import com.example.flowsheet.solver.model.ProcessStream;
import com.example.flowsheet.solver.model.Unit;
import com.example.flowsheet.solver.model.UnitType;
import org.junit.jupiter.api.Test;

import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.*;

class TopologicalSorterTest {

    private final TopologicalSorter sorter = new TopologicalSorter();

    @Test
    void placesUpstreamUnitsBeforeDownstreamUnits() {
        Flowsheet flowsheet = new Flowsheet(
                List.of(new Component("A", "A")),
                List.of(
                        new Unit("F1", UnitType.FEED, Map.of()),
                        new Unit("F2", UnitType.FEED, Map.of()),
                        new Unit("M1", UnitType.MIXER, Map.of()),
                        new Unit("P1", UnitType.PRODUCT, Map.of())
                ),
                List.of(
                        new ProcessStream("S1", "F1", "M1"),
                        new ProcessStream("S2", "F2", "M1"),
                        new ProcessStream("S3", "M1", "P1")
                )
        );

        List<String> order = sorter.sort(flowsheet).stream()
                .map(Unit::id)
                .toList();

        assertTrue(order.indexOf("F1") < order.indexOf("M1"));
        assertTrue(order.indexOf("F2") < order.indexOf("M1"));
        assertTrue(order.indexOf("M1") < order.indexOf("P1"));
    }

    @Test
    void rejectsARecycleCycle() {
        Flowsheet flowsheet = new Flowsheet(
                List.of(new Component("A", "A")),
                List.of(
                        new Unit("R1", UnitType.REACTOR, Map.of()),
                        new Unit("R2", UnitType.REACTOR, Map.of())
                ),
                List.of(
                        new ProcessStream("S1", "R1", "R2"),
                        new ProcessStream("S2", "R2", "R1")
                )
        );

        IllegalArgumentException error = assertThrows(
                IllegalArgumentException.class,
                () -> sorter.sort(flowsheet)
        );

        assertTrue(error.getMessage().contains("cycle"));
    }
}