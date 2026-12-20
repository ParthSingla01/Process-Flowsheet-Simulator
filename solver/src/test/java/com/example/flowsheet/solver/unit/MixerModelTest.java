package com.example.flowsheet.solver.unit;

import com.example.flowsheet.solver.model.StreamState;
import org.junit.jupiter.api.Test;

import java.util.List;

import static org.junit.jupiter.api.Assertions.*;

class MixerModelTest {

    private final MixerModel mixerModel = new MixerModel();

    @Test
    void sumsComponentFlowsAcrossInlets() {
        StreamState output = mixerModel.calculate(List.of(
                new StreamState(List.of(60.0, 40.0)),
                new StreamState(List.of(10.0, 40.0))
        ));

        assertEquals(List.of(70.0, 80.0), output.componentMolarFlows());
        assertEquals(150.0, output.totalFlow(), 1e-9);
    }

    @Test
    void rejectsFewerThanTwoInlets() {
        assertThrows(
                IllegalArgumentException.class,
                () -> mixerModel.calculate(List.of(new StreamState(List.of(1.0))))
        );
    }

    @Test
    void rejectsInletsWithDifferentComponentCounts() {
        assertThrows(
                IllegalArgumentException.class,
                () -> mixerModel.calculate(List.of(
                        new StreamState(List.of(1.0, 2.0)),
                        new StreamState(List.of(3.0))
                ))
        );
    }
}