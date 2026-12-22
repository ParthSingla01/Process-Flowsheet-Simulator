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
    void acceptsValidSplitterParameters() {
        assertDoesNotThrow(() -> validator.validate(splitterFlowsheet(
                Map.<String, Object>of(
                        "splitFractions",
                        Map.of("S2", 0.4, "S3", 0.6)
                )
        )));
    }

    @Test
    void acceptsValidSeparatorParameters() {
        assertDoesNotThrow(() -> validator.validate(separatorFlowsheet(
                Map.<String, Object>of(
                        "componentRecoveryByOutlet",
                        Map.of(
                                "S2", List.of(0.4),
                                "S3", List.of(0.6)
                        )
                )
        )));
    }

    @Test
    void acceptsValidReactorParameters() {
        assertDoesNotThrow(() -> validator.validate(reactorFlowsheet(
                Map.<String, Object>of(
                        "basisComponent", "A",
                        "stoichiometry", List.of(-1.0, 1.0),
                        "conversion", 0.5
                )
        )));
    }

    @Test
    void rejectsNonPositiveFeedFlow() {
        Flowsheet flowsheet = feedToProduct(
                oneComponent(),
                Map.<String, Object>of(
                        "totalFlow", 0.0,
                        "moleFractions", List.of(1.0)
                )
        );

        IllegalArgumentException error = assertThrows(
                IllegalArgumentException.class,
                () -> validator.validate(flowsheet)
        );

        assertTrue(error.getMessage().contains("total flow must be finite and positive"));
    }

    @Test
    void rejectsFeedFractionsWithWrongComponentCount() {
        Flowsheet flowsheet = feedToProduct(
                List.of(
                        new Component("A", "A"),
                        new Component("B", "B")
                ),
                Map.<String, Object>of(
                        "totalFlow", 100.0,
                        "moleFractions", List.of(1.0)
                )
        );

        IllegalArgumentException error = assertThrows(
                IllegalArgumentException.class,
                () -> validator.validate(flowsheet)
        );

        assertTrue(error.getMessage().contains("one mole fraction per component"));
    }

    @Test
    void rejectsFeedFractionsThatDoNotSumToOne() {
        Flowsheet flowsheet = feedToProduct(
                List.of(
                        new Component("A", "A"),
                        new Component("B", "B")
                ),
                Map.<String, Object>of(
                        "totalFlow", 100.0,
                        "moleFractions", List.of(0.4, 0.4)
                )
        );

        IllegalArgumentException error = assertThrows(
                IllegalArgumentException.class,
                () -> validator.validate(flowsheet)
        );

        assertTrue(error.getMessage().contains("mole fractions must sum to 1"));
    }

    @Test
    void rejectsUnknownUnitParameters() {
        Flowsheet flowsheet = feedToProduct(
                oneComponent(),
                Map.<String, Object>of(
                        "totalFlow", 100.0,
                        "moleFractions", List.of(1.0),
                        "temperature", 300.0
                )
        );

        IllegalArgumentException error = assertThrows(
                IllegalArgumentException.class,
                () -> validator.validate(flowsheet)
        );

        assertTrue(error.getMessage().contains("unknown parameter: temperature"));
    }

    @Test
    void rejectsSplitterFractionsThatDoNotSumToOne() {
        Flowsheet flowsheet = splitterFlowsheet(
                Map.<String, Object>of(
                        "splitFractions",
                        Map.of("S2", 0.4, "S3", 0.4)
                )
        );

        IllegalArgumentException error = assertThrows(
                IllegalArgumentException.class,
                () -> validator.validate(flowsheet)
        );

        assertTrue(error.getMessage().contains("Splitter SP1 fractions must sum to 1"));
    }

    @Test
    void rejectsSplitterMissingAnOutletFraction() {
        Flowsheet flowsheet = splitterFlowsheet(
                Map.<String, Object>of(
                        "splitFractions",
                        Map.of("S2", 1.0)
                )
        );

        IllegalArgumentException error = assertThrows(
                IllegalArgumentException.class,
                () -> validator.validate(flowsheet)
        );

        assertTrue(error.getMessage().contains(
                "needs one split fraction for each outlet stream"
        ));
    }

    @Test
    void rejectsSeparatorRecoveriesThatDoNotSumToOne() {
        Flowsheet flowsheet = separatorFlowsheet(
                Map.<String, Object>of(
                        "componentRecoveryByOutlet",
                        Map.of(
                                "S2", List.of(0.4),
                                "S3", List.of(0.4)
                        )
                )
        );

        IllegalArgumentException error = assertThrows(
                IllegalArgumentException.class,
                () -> validator.validate(flowsheet)
        );

        assertTrue(error.getMessage().contains(
                "Separator recoveries for component A must sum to 1"
        ));
    }

    @Test
    void rejectsSeparatorRecoveryVectorWithWrongLength() {
        Flowsheet flowsheet = separatorFlowsheet(
                Map.<String, Object>of(
                        "componentRecoveryByOutlet",
                        Map.of(
                                "S2", List.of(0.5, 0.5),
                                "S3", List.of(1.0)
                        )
                )
        );

        IllegalArgumentException error = assertThrows(
                IllegalArgumentException.class,
                () -> validator.validate(flowsheet)
        );

        assertTrue(error.getMessage().contains(
                "Recovery vector for S2 must contain 1 values"
        ));
    }

    @Test
    void rejectsReactorWithUnknownBasisComponent() {
        Flowsheet flowsheet = reactorFlowsheet(
                Map.<String, Object>of(
                        "basisComponent", "MISSING",
                        "stoichiometry", List.of(-1.0, 1.0),
                        "conversion", 0.5
                )
        );

        IllegalArgumentException error = assertThrows(
                IllegalArgumentException.class,
                () -> validator.validate(flowsheet)
        );

        assertTrue(error.getMessage().contains("must select a valid basis component"));
    }

    @Test
    void rejectsReactorConversionOutsideRange() {
        Flowsheet flowsheet = reactorFlowsheet(
                Map.<String, Object>of(
                        "basisComponent", "A",
                        "stoichiometry", List.of(-1.0, 1.0),
                        "conversion", 1.1
                )
        );

        IllegalArgumentException error = assertThrows(
                IllegalArgumentException.class,
                () -> validator.validate(flowsheet)
        );

        assertTrue(error.getMessage().contains("conversion must be between 0 and 1"));
    }

    @Test
    void acceptsTwoUnitDirectedCycleWhenUnitsAndParametersAreValid() {
        Map<String, Object> reactorParams = validSingleComponentReactorParams();
        Flowsheet flowsheet = new Flowsheet(
                oneComponent(),
                List.of(
                        new Unit("R1", UnitType.REACTOR, reactorParams),
                        new Unit("R2", UnitType.REACTOR, reactorParams)
                ),
                List.of(
                        new ProcessStream("S1", "R1", "R2"),
                        new ProcessStream("S2", "R2", "R1")
                )
        );

        assertDoesNotThrow(() -> validator.validate(flowsheet));
    }

    @Test
    void acceptsSelfLoopWhenUnitAndParametersAreValid() {
        Flowsheet flowsheet = new Flowsheet(
                oneComponent(),
                List.of(new Unit(
                        "R1",
                        UnitType.REACTOR,
                        validSingleComponentReactorParams()
                )),
                List.of(new ProcessStream("S1", "R1", "R1"))
        );

        assertDoesNotThrow(() -> validator.validate(flowsheet));
    }

    @Test
    void rejectsDuplicateUnitIds() {
        Flowsheet flowsheet = new Flowsheet(
                oneComponent(),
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
                oneComponent(),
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
                oneComponent(),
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
                oneComponent(),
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
                oneComponent(),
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
        return feedToProduct(
                oneComponent(),
                Map.<String, Object>of(
                        "totalFlow", 100.0,
                        "moleFractions", List.of(1.0)
                )
        );
    }

    private Flowsheet feedToProduct(
            List<Component> components,
            Map<String, Object> feedParams
    ) {
        return new Flowsheet(
                components,
                List.of(
                        new Unit("F1", UnitType.FEED, feedParams),
                        new Unit("P1", UnitType.PRODUCT, Map.of())
                ),
                List.of(new ProcessStream("S1", "F1", "P1"))
        );
    }

    private Flowsheet splitterFlowsheet(Map<String, Object> splitterParams) {
        return new Flowsheet(
                oneComponent(),
                List.of(
                        new Unit(
                                "F1",
                                UnitType.FEED,
                                Map.<String, Object>of(
                                        "totalFlow", 100.0,
                                        "moleFractions", List.of(1.0)
                                )
                        ),
                        new Unit("SP1", UnitType.SPLITTER, splitterParams),
                        new Unit("P1", UnitType.PRODUCT, Map.of()),
                        new Unit("P2", UnitType.PRODUCT, Map.of())
                ),
                List.of(
                        new ProcessStream("S1", "F1", "SP1"),
                        new ProcessStream("S2", "SP1", "P1"),
                        new ProcessStream("S3", "SP1", "P2")
                )
        );
    }

    private Flowsheet separatorFlowsheet(Map<String, Object> separatorParams) {
        return new Flowsheet(
                oneComponent(),
                List.of(
                        new Unit(
                                "F1",
                                UnitType.FEED,
                                Map.<String, Object>of(
                                        "totalFlow", 100.0,
                                        "moleFractions", List.of(1.0)
                                )
                        ),
                        new Unit("SEP1", UnitType.SEPARATOR, separatorParams),
                        new Unit("P1", UnitType.PRODUCT, Map.of()),
                        new Unit("P2", UnitType.PRODUCT, Map.of())
                ),
                List.of(
                        new ProcessStream("S1", "F1", "SEP1"),
                        new ProcessStream("S2", "SEP1", "P1"),
                        new ProcessStream("S3", "SEP1", "P2")
                )
        );
    }

    private Flowsheet reactorFlowsheet(Map<String, Object> reactorParams) {
        return new Flowsheet(
                List.of(
                        new Component("A", "A"),
                        new Component("B", "B")
                ),
                List.of(
                        new Unit(
                                "F1",
                                UnitType.FEED,
                                Map.<String, Object>of(
                                        "totalFlow", 100.0,
                                        "moleFractions", List.of(1.0, 0.0)
                                )
                        ),
                        new Unit("R1", UnitType.REACTOR, reactorParams),
                        new Unit("P1", UnitType.PRODUCT, Map.of())
                ),
                List.of(
                        new ProcessStream("S1", "F1", "R1"),
                        new ProcessStream("S2", "R1", "P1")
                )
        );
    }

    private Map<String, Object> validSingleComponentReactorParams() {
        return Map.<String, Object>of(
                "basisComponent", "A",
                "stoichiometry", List.of(-1.0),
                "conversion", 0.5
        );
    }

    private List<Component> oneComponent() {
        return List.of(new Component("A", "A"));
    }
}
