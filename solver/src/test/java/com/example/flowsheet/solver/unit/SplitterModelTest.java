package com.example.flowsheet.solver.unit;

import com.example.flowsheet.solver.model.StreamState;
import org.junit.jupiter.api.Test;

import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.*;

class SplitterModelTest {

    private final SplitterModel splitterModel = new SplitterModel();

    @Test
    void splitsEveryComponentByTheSameFractions() {
        Map<String, StreamState> outputs = splitterModel.calculate(
                new StreamState(List.of(30.0, 90.0)),
                Map.of("S_TO_P1", 0.4, "S_TO_P2", 0.6)
        );

        assertEquals(List.of(12.0, 36.0),
                outputs.get("S_TO_P1").componentMolarFlows());
        assertEquals(48.0, outputs.get("S_TO_P1").totalFlow(), 1e-9);

        assertEquals(List.of(18.0, 54.0),
                outputs.get("S_TO_P2").componentMolarFlows());
        assertEquals(72.0, outputs.get("S_TO_P2").totalFlow(), 1e-9);
    }

    @Test
    void rejectsFractionsThatDoNotSumToOne() {
        assertThrows(
                IllegalArgumentException.class,
                () -> splitterModel.calculate(
                        new StreamState(List.of(30.0, 90.0)),
                        Map.of("S1", 0.4, "S2", 0.5)
                )
        );
    }

    @Test
    void rejectsNegativeSplitFractions() {
        assertThrows(
                IllegalArgumentException.class,
                () -> splitterModel.calculate(
                        new StreamState(List.of(30.0, 90.0)),
                        Map.of("S1", 1.1, "S2", -0.1)
                )
        );
    }
}