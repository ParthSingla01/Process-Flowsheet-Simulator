package com.example.flowsheet.solver.unit;

import com.example.flowsheet.solver.model.StreamState;
import org.junit.jupiter.api.Test;

import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.*;

class SeparatorModelTest {

    private final SeparatorModel separatorModel = new SeparatorModel();

    @Test
    void distributesEachComponentByItsOutletRecovery() {
        Map<String, StreamState> outputs = separatorModel.calculate(
                new StreamState(List.of(30.0, 90.0, 10.0)),
                Map.of(
                        "S_PRODUCT", List.of(0.0, 1.0, 0.0),
                        "S_GAS", List.of(1.0, 0.0, 1.0)
                )
        );

        assertEquals(List.of(0.0, 90.0, 0.0),
                outputs.get("S_PRODUCT").componentMolarFlows());
        assertEquals(List.of(30.0, 0.0, 10.0),
                outputs.get("S_GAS").componentMolarFlows());
    }

    @Test
    void rejectsRecoveriesThatDoNotSumToOneForEachComponent() {
        assertThrows(
                IllegalArgumentException.class,
                () -> separatorModel.calculate(
                        new StreamState(List.of(30.0, 90.0)),
                        Map.of(
                                "S1", List.of(0.2, 1.0),
                                "S2", List.of(0.7, 0.0)
                        )
                )
        );
    }

    @Test
    void rejectsRecoveryVectorsWithWrongLength() {
        assertThrows(
                IllegalArgumentException.class,
                () -> separatorModel.calculate(
                        new StreamState(List.of(30.0, 90.0)),
                        Map.of(
                                "S1", List.of(0.0),
                                "S2", List.of(1.0)
                        )
                )
        );
    }
}