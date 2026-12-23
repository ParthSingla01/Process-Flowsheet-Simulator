package com.example.flowsheet.solver;

import com.example.flowsheet.solver.model.Component;
import com.example.flowsheet.solver.model.Flowsheet;
import com.example.flowsheet.solver.model.ProcessStream;
import com.example.flowsheet.solver.model.StreamState;
import com.example.flowsheet.solver.model.Unit;
import com.example.flowsheet.solver.model.UnitType;
import org.junit.jupiter.api.Test;

import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

class FlowsheetSolverTest {

    @Test
    void solvesTwoFeedMixerFlowsheet() {
        Flowsheet flowsheet = new Flowsheet(
                List.of(
                        new Component("A", "A"),
                        new Component("B", "B")
                ),
                List.of(
                        new Unit("F1", UnitType.FEED, Map.of(
                                "totalFlow", 100.0,
                                "moleFractions", List.of(0.6, 0.4)
                        )),
                        new Unit("F2", UnitType.FEED, Map.of(
                                "totalFlow", 50.0,
                                "moleFractions", List.of(0.2, 0.8)
                        )),
                        new Unit("M1", UnitType.MIXER, Map.of()),
                        new Unit("P1", UnitType.PRODUCT, Map.of())
                ),
                List.of(
                        new ProcessStream("S_F1_M1", "F1", "M1"),
                        new ProcessStream("S_F2_M1", "F2", "M1"),
                        new ProcessStream("S_M1_P1", "M1", "P1")
                )
        );

        SolveResult solveResult = new FlowsheetSolver().solveDetailed(flowsheet);
        Map<String, StreamState> result = solveResult.streamStates();

        assertEquals(0, solveResult.iterations());
        assertEquals(0.0, solveResult.residual(), 0.0);
        assertEquals(
                List.of(70.0, 80.0),
                result.get("S_M1_P1").componentMolarFlows()
        );
        assertEquals(150.0, result.get("S_M1_P1").totalFlow(), 1e-9);
    }

    @Test
    void solvesSplitterFlowsheet() {
        Flowsheet flowsheet = new Flowsheet(
                List.of(
                        new Component("A", "A"),
                        new Component("B", "B")
                ),
                List.of(
                        new Unit("F1", UnitType.FEED, Map.of(
                                "totalFlow", 120.0,
                                "moleFractions", List.of(0.25, 0.75)
                        )),
                        new Unit("SP1", UnitType.SPLITTER, Map.of(
                                "splitFractions", Map.of(
                                        "S_TO_P1", 0.4,
                                        "S_TO_P2", 0.6
                                )
                        )),
                        new Unit("P1", UnitType.PRODUCT, Map.of()),
                        new Unit("P2", UnitType.PRODUCT, Map.of())
                ),
                List.of(
                        new ProcessStream("S_FEED_SPLIT", "F1", "SP1"),
                        new ProcessStream("S_TO_P1", "SP1", "P1"),
                        new ProcessStream("S_TO_P2", "SP1", "P2")
                )
        );

        Map<String, StreamState> result = new FlowsheetSolver().solve(flowsheet);

        assertEquals(
                List.of(12.0, 36.0),
                result.get("S_TO_P1").componentMolarFlows()
        );
        assertEquals(48.0, result.get("S_TO_P1").totalFlow(), 1e-9);

        assertEquals(
                List.of(18.0, 54.0),
                result.get("S_TO_P2").componentMolarFlows()
        );
        assertEquals(72.0, result.get("S_TO_P2").totalFlow(), 1e-9);
    }

    @Test
    void solvesReactorConversionFlowsheet() {
        Flowsheet flowsheet = new Flowsheet(
                List.of(
                        new Component("A", "A"),
                        new Component("B", "B"),
                        new Component("I", "I")
                ),
                List.of(
                        new Unit("F1", UnitType.FEED, Map.of(
                                "totalFlow", 100.0,
                                "moleFractions", List.of(0.5, 0.2, 0.3)
                        )),
                        new Unit("R1", UnitType.REACTOR, Map.of(
                                "stoichiometry", List.of(-1.0, 1.0, 0.0),
                                "basisComponent", "A",
                                "conversion", 0.8
                        )),
                        new Unit("P1", UnitType.PRODUCT, Map.of())
                ),
                List.of(
                        new ProcessStream("S_FEED_REACTOR", "F1", "R1"),
                        new ProcessStream("S_REACTOR_P1", "R1", "P1")
                )
        );

        Map<String, StreamState> result = new FlowsheetSolver().solve(flowsheet);

        assertEquals(
                List.of(10.0, 60.0, 30.0),
                result.get("S_REACTOR_P1").componentMolarFlows()
        );
        assertEquals(100.0, result.get("S_REACTOR_P1").totalFlow(), 1e-9);
    }

    @Test
    void solvesSelectiveSeparatorFlowsheet() {
        Flowsheet flowsheet = new Flowsheet(
                List.of(
                        new Component("A", "A"),
                        new Component("B", "B"),
                        new Component("I", "I")
                ),
                List.of(
                        new Unit("F1", UnitType.FEED, Map.of(
                                "totalFlow", 130.0,
                                "moleFractions", List.of(
                                        30.0 / 130.0,
                                        90.0 / 130.0,
                                        10.0 / 130.0
                                )
                        )),
                        new Unit("SEP1", UnitType.SEPARATOR, Map.of(
                                "componentRecoveryByOutlet", Map.of(
                                        "S_B_PRODUCT", List.of(0.0, 1.0, 0.0),
                                        "S_GAS", List.of(1.0, 0.0, 1.0)
                                )
                        )),
                        new Unit("P_B", UnitType.PRODUCT, Map.of()),
                        new Unit("P_GAS", UnitType.PRODUCT, Map.of())
                ),
                List.of(
                        new ProcessStream("S_FEED", "F1", "SEP1"),
                        new ProcessStream("S_B_PRODUCT", "SEP1", "P_B"),
                        new ProcessStream("S_GAS", "SEP1", "P_GAS")
                )
        );

        Map<String, StreamState> result = new FlowsheetSolver().solve(flowsheet);

        assertEquals(90.0, result.get("S_B_PRODUCT").totalFlow(), 1e-9);
        assertEquals(40.0, result.get("S_GAS").totalFlow(), 1e-9);
        assertEquals(
                90.0,
                result.get("S_B_PRODUCT").componentMolarFlows().get(1),
                1e-9
        );
        assertEquals(
                30.0,
                result.get("S_GAS").componentMolarFlows().get(0),
                1e-9
        );
        assertEquals(
                10.0,
                result.get("S_GAS").componentMolarFlows().get(2),
                1e-9
        );
    }

    @Test
    void solvesRecyclePurgeFlowsheet() {
        Flowsheet flowsheet = new Flowsheet(
                List.of(
                        new Component("A", "A"),
                        new Component("B", "B"),
                        new Component("I", "I")
                ),
                List.of(
                        new Unit("FRESH", UnitType.FEED, Map.of(
                                "totalFlow", 110.0,
                                "moleFractions", List.of(
                                        100.0 / 110.0,
                                        0.0,
                                        10.0 / 110.0
                                )
                        )),
                        new Unit("M1", UnitType.MIXER, Map.of()),
                        new Unit("R1", UnitType.REACTOR, Map.of(
                                "stoichiometry", List.of(-1.0, 1.0, 0.0),
                                "basisComponent", "A",
                                "conversion", 0.5
                        )),
                        new Unit("SEP1", UnitType.SEPARATOR, Map.of(
                                "componentRecoveryByOutlet", Map.of(
                                        "S_B_PRODUCT", List.of(0.0, 1.0, 0.0),
                                        "S_GAS", List.of(1.0, 0.0, 1.0)
                                )
                        )),
                        new Unit("SP1", UnitType.SPLITTER, Map.of(
                                "splitFractions", Map.of(
                                        "S_RECYCLE", 0.9,
                                        "S_PURGE", 0.1
                                )
                        )),
                        new Unit("P_B", UnitType.PRODUCT, Map.of()),
                        new Unit("P_PURGE", UnitType.PRODUCT, Map.of())
                ),
                List.of(
                        new ProcessStream("S_FRESH", "FRESH", "M1"),
                        new ProcessStream("S_RECYCLE", "SP1", "M1"),
                        new ProcessStream("S_MIXED", "M1", "R1"),
                        new ProcessStream("S_EFFLUENT", "R1", "SEP1"),
                        new ProcessStream("S_B_PRODUCT", "SEP1", "P_B"),
                        new ProcessStream("S_GAS", "SEP1", "SP1"),
                        new ProcessStream("S_PURGE", "SP1", "P_PURGE")
                )
        );

        SolveResult solveResult = new FlowsheetSolver().solveDetailed(flowsheet);
        Map<String, StreamState> result = solveResult.streamStates();

        assertTrue(solveResult.iterations() > 0);
        assertTrue(solveResult.iterations() < 1_000);
        assertTrue(solveResult.residual() <= 1e-10);

        assertComponentFlows(
                List.of(900.0 / 11.0, 0.0, 90.0),
                result.get("S_RECYCLE"),
                1e-6
        );
        assertComponentFlows(
                List.of(2000.0 / 11.0, 0.0, 100.0),
                result.get("S_MIXED"),
                1e-6
        );
        assertComponentFlows(
                List.of(1000.0 / 11.0, 1000.0 / 11.0, 100.0),
                result.get("S_EFFLUENT"),
                1e-6
        );
        assertComponentFlows(
                List.of(0.0, 1000.0 / 11.0, 0.0),
                result.get("S_B_PRODUCT"),
                1e-6
        );
        assertComponentFlows(
                List.of(100.0 / 11.0, 0.0, 10.0),
                result.get("S_PURGE"),
                1e-6
        );
    }

    @Test
    void reportsRecycleNonConvergenceWithDedicatedException() {
        RecycleConvergenceException error = assertThrows(
                RecycleConvergenceException.class,
                () -> new FlowsheetSolver().solve(nonConvergingRecycleFlowsheet())
        );

        assertTrue(error.getMessage().contains(
                "Recycle calculation did not converge after 1000 iterations"
        ));
        assertTrue(error.getMessage().contains(
                "maximum relative residual was"
        ));
    }

    private Flowsheet nonConvergingRecycleFlowsheet() {
        return new Flowsheet(
                List.of(
                        new Component("A", "A"),
                        new Component("B", "B")
                ),
                List.of(
                        new Unit("F1", UnitType.FEED, Map.of(
                                "totalFlow", 1.0,
                                "moleFractions", List.of(1.0, 0.0)
                        )),
                        new Unit("M1", UnitType.MIXER, Map.of()),
                        new Unit("R1", UnitType.REACTOR, Map.of(
                                "basisComponent", "A",
                                "stoichiometry", List.of(-1.0, 2.0),
                                "conversion", 1.0
                        )),
                        new Unit("R2", UnitType.REACTOR, Map.of(
                                "basisComponent", "B",
                                "stoichiometry", List.of(2.0, -1.0),
                                "conversion", 1.0
                        )),
                        new Unit("SP1", UnitType.SPLITTER, Map.of(
                                "splitFractions", Map.of(
                                        "S_RECYCLE", 0.5,
                                        "S_PURGE", 0.5
                                )
                        )),
                        new Unit("P1", UnitType.PRODUCT, Map.of())
                ),
                List.of(
                        new ProcessStream("S_FRESH", "F1", "M1"),
                        new ProcessStream("S_RECYCLE", "SP1", "M1"),
                        new ProcessStream("S_MIXED", "M1", "R1"),
                        new ProcessStream("S_R1_R2", "R1", "R2"),
                        new ProcessStream("S_R2_SP1", "R2", "SP1"),
                        new ProcessStream("S_PURGE", "SP1", "P1")
                )
        );
    }

    private static void assertComponentFlows(
            List<Double> expected,
            StreamState actual,
            double tolerance
    ) {
        assertEquals(expected.size(), actual.componentMolarFlows().size());

        for (int i = 0; i < expected.size(); i++) {
            assertEquals(
                    expected.get(i),
                    actual.componentMolarFlows().get(i),
                    tolerance
            );
        }
    }
}
