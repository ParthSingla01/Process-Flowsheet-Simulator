package com.example.flowsheet.solver.unit;

import com.example.flowsheet.solver.model.StreamState;
import org.junit.jupiter.api.Test;

import java.util.List;

import static org.junit.jupiter.api.Assertions.*;

class ReactorModelTest {

    private final ReactorModel reactorModel = new ReactorModel();

    @Test
    void appliesConversionAndStoichiometry() {
        StreamState output = reactorModel.calculate(
                new StreamState(List.of(50.0, 20.0, 30.0)),
                List.of(-1.0, 1.0, 0.0),
                0,
                0.8
        );

        assertEquals(List.of(10.0, 60.0, 30.0), output.componentMolarFlows());
        assertEquals(100.0, output.totalFlow(), 1e-9);
    }

    @Test
    void rejectsReactionThatWouldMakeAComponentFlowNegative() {
        assertThrows(
                IllegalArgumentException.class,
                () -> reactorModel.calculate(
                        new StreamState(List.of(10.0, 1.0, 0.0)),
                        List.of(-1.0, -1.0, 1.0),
                        0,
                        1.0
                )
        );
    }

    @Test
    void rejectsConversionOutsideZeroToOne() {
        assertThrows(
                IllegalArgumentException.class,
                () -> reactorModel.calculate(
                        new StreamState(List.of(10.0, 0.0)),
                        List.of(-1.0, 1.0),
                        0,
                        1.1
                )
        );
    }
}