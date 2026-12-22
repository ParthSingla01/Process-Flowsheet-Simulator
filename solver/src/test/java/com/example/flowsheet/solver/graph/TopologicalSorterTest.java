package com.example.flowsheet.solver.graph;

import com.example.flowsheet.solver.model.Component;
import com.example.flowsheet.solver.model.Flowsheet;
import com.example.flowsheet.solver.model.ProcessStream;
import com.example.flowsheet.solver.model.Unit;
import com.example.flowsheet.solver.model.UnitType;
import org.junit.jupiter.api.Test;

import java.util.List;
import java.util.Map;
import java.util.Set;

import static org.junit.jupiter.api.Assertions.*;

class TopologicalSorterTest {

    private final TopologicalSorter sorter = new TopologicalSorter();

    @Test
    void placesUpstreamUnitsBeforeDownstreamUnits() {
        Flowsheet flowsheet = new Flowsheet(
                List.of(new Component("A", "A")),
                List.of(
                        new Unit(
                                "F1",
                                UnitType.FEED,
                                Map.<String, Object>of(
                                        "totalFlow", 100.0,
                                        "moleFractions", List.of(1.0)
                                )
                        ),
                        new Unit(
                                "F2",
                                UnitType.FEED,
                                Map.<String, Object>of(
                                        "totalFlow", 50.0,
                                        "moleFractions", List.of(1.0)
                                )
                        ),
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
    void identifiesTearStreamForRecycleCycle() {
        Flowsheet flowsheet = twoReactorCycle();

        assertEquals(
                List.of("S2"),
                sorter.findTearStreamIds(flowsheet)
        );
    }

    @Test
    void sortsRecycleGraphAfterExcludingTearStream() {
        Flowsheet flowsheet = twoReactorCycle();

        List<String> order = sorter.sortIgnoringStreams(
                        flowsheet,
                        Set.of("S2")
                ).stream()
                .map(Unit::id)
                .toList();

        assertEquals(List.of("R1", "R2"), order);
    }

    @Test
    void rejectsRecycleCycleWhenSortingWithoutTear() {
        Flowsheet flowsheet = twoReactorCycle();

        IllegalArgumentException error = assertThrows(
                IllegalArgumentException.class,
                () -> sorter.sort(flowsheet)
        );

        assertTrue(error.getMessage().contains("cycle"));
    }

    private Flowsheet twoReactorCycle() {
        Map<String, Object> reactorParams = Map.of(
                "basisComponent", "A",
                "stoichiometry", List.of(-1.0),
                "conversion", 0.5
        );

        return new Flowsheet(
                List.of(new Component("A", "A")),
                List.of(
                        new Unit("R1", UnitType.REACTOR, reactorParams),
                        new Unit("R2", UnitType.REACTOR, reactorParams)
                ),
                List.of(
                        new ProcessStream("S1", "R1", "R2"),
                        new ProcessStream("S2", "R2", "R1")
                )
        );
    }
}