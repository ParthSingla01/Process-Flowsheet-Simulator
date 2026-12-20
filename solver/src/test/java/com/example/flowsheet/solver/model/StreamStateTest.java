package com.example.flowsheet.solver.model;

import org.junit.jupiter.api.Test;

import java.util.List;

import static org.junit.jupiter.api.Assertions.*;

class StreamStateTest {

    @Test
    void calculatesTotalFlowAndMoleFractions() {
        StreamState state = new StreamState(List.of(60.0, 40.0));

        assertEquals(100.0, state.totalFlow(), 1e-9);

        List<Double> fractions = state.moleFractions().orElseThrow();
        assertEquals(0.6, fractions.get(0), 1e-12);
        assertEquals(0.4, fractions.get(1), 1e-12);
    }

    @Test
    void zeroTotalFlowHasNoMoleFractions() {
        StreamState state = new StreamState(List.of(0.0, 0.0));

        assertEquals(0.0, state.totalFlow(), 1e-9);
        assertTrue(state.moleFractions().isEmpty());
    }

    @Test
    void rejectsNegativeComponentFlow() {
        assertThrows(
                IllegalArgumentException.class,
                () -> new StreamState(List.of(1.0, -1.0))
        );
    }

    @Test
    void rejectsNonFiniteComponentFlow() {
        assertThrows(
                IllegalArgumentException.class,
                () -> new StreamState(List.of(Double.NaN))
        );
    }
}