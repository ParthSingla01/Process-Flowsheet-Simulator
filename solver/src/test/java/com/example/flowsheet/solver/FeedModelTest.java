package com.example.flowsheet.solver;

import com.example.flowsheet.solver.model.StreamState;
import com.example.flowsheet.solver.unit.FeedModel;
import org.junit.jupiter.api.Test;

import java.util.List;

import static org.junit.jupiter.api.Assertions.*;

class FeedModelTest {

    private final FeedModel feedModel = new FeedModel();

    @Test
    void convertsTotalFlowAndMoleFractionsToComponentFlows() {
        StreamState result = feedModel.calculate(100.0, List.of(0.6, 0.4));

        assertEquals(List.of(60.0, 40.0), result.componentMolarFlows());
        assertEquals(100.0, result.totalFlow(), 1e-9);
    }

    @Test
    void rejectsMoleFractionsThatDoNotSumToOne() {
        assertThrows(
                IllegalArgumentException.class,
                () -> feedModel.calculate(100.0, List.of(0.5, 0.6))
        );
    }

    @Test
    void rejectsNonPositiveFeedFlow() {
        assertThrows(
                IllegalArgumentException.class,
                () -> feedModel.calculate(0.0, List.of(1.0))
        );
    }
}