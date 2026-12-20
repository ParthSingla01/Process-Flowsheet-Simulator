package com.example.flowsheet.solver.validation;

import com.example.flowsheet.solver.model.Component;
import com.example.flowsheet.solver.model.Flowsheet;
import com.example.flowsheet.solver.model.ProcessStream;
import com.example.flowsheet.solver.model.Unit;
import com.example.flowsheet.solver.model.UnitType;
import org.junit.jupiter.api.Test;

import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.*;

class FlowsheetValidatorTest {

    private final FlowsheetValidator validator = new FlowsheetValidator();

    @Test
    void acceptsValidFlowsheet() {
        assertDoesNotThrow(() -> validator.validate(validFlowsheet()));
    }

    @Test
    void rejectsDuplicateUnitIds() {
        Flowsheet flowsheet = new Flowsheet(
                List.of(new Component("A", "A")),
                List.of(
                        new Unit("U1", UnitType.FEED, Map.of()),
                        new Unit("U1", UnitType.PRODUCT, Map.of())
                ),
                List.of()
        );

        IllegalArgumentException error = assertThrows(
                IllegalArgumentException.class,
                () -> validator.validate(flowsheet)
        );

        assertTrue(error.getMessage().contains("Duplicate unit ID"));
    }

    @Test
    void rejectsUnknownSourceUnit() {
        Flowsheet flowsheet = new Flowsheet(
                List.of(new Component("A", "A")),
                validFlowsheet().units(),
                List.of(new ProcessStream("S1", "MISSING", "P1"))
        );

        IllegalArgumentException error = assertThrows(
                IllegalArgumentException.class,
                () -> validator.validate(flowsheet)
        );

        assertTrue(error.getMessage().contains("unknown source unit"));
    }

    @Test
    void rejectsUnknownDestinationUnit() {
        Flowsheet flowsheet = new Flowsheet(
                List.of(new Component("A", "A")),
                validFlowsheet().units(),
                List.of(new ProcessStream("S1", "F1", "MISSING"))
        );

        IllegalArgumentException error = assertThrows(
                IllegalArgumentException.class,
                () -> validator.validate(flowsheet)
        );

        assertTrue(error.getMessage().contains("unknown destination unit"));
    }

    @Test
    void rejectsMixerWithOnlyOneInlet() {
        Flowsheet flowsheet = new Flowsheet(
                List.of(new Component("A", "A")),
                List.of(
                        new Unit("F1", UnitType.FEED, Map.of()),
                        new Unit("M1", UnitType.MIXER, Map.of()),
                        new Unit("P1", UnitType.PRODUCT, Map.of())
                ),
                List.of(
                        new ProcessStream("S1", "F1", "M1"),
                        new ProcessStream("S2", "M1", "P1")
                )
        );

        IllegalArgumentException error = assertThrows(
                IllegalArgumentException.class,
                () -> validator.validate(flowsheet)
        );

        assertTrue(error.getMessage().contains("M1"));
    }

    @Test
    void rejectsSplitterWithOnlyOneOutlet() {
        Flowsheet flowsheet = new Flowsheet(
                List.of(new Component("A", "A")),
                List.of(
                        new Unit("F1", UnitType.FEED, Map.of()),
                        new Unit("SP1", UnitType.SPLITTER, Map.of()),
                        new Unit("P1", UnitType.PRODUCT, Map.of())
                ),
                List.of(
                        new ProcessStream("S1", "F1", "SP1"),
                        new ProcessStream("S2", "SP1", "P1")
                )
        );

        IllegalArgumentException error = assertThrows(
                IllegalArgumentException.class,
                () -> validator.validate(flowsheet)
        );

        assertTrue(error.getMessage().contains("SP1"));
    }

    private Flowsheet validFlowsheet() {
        return new Flowsheet(
                List.of(new Component("A", "A")),
                List.of(
                        new Unit("F1", UnitType.FEED, Map.of()),
                        new Unit("P1", UnitType.PRODUCT, Map.of())
                ),
                List.of(new ProcessStream("S1", "F1", "P1"))
        );
    }
}