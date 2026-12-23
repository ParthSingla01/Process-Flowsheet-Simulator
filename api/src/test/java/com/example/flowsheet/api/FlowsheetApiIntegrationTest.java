package com.example.flowsheet.api;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;

import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@Testcontainers
@SpringBootTest
@AutoConfigureMockMvc
class FlowsheetApiIntegrationTest {

    @Container
    static final PostgreSQLContainer<?> postgres =
            new PostgreSQLContainer<>("postgres:16")
                    .withDatabaseName("flowsheet_test")
                    .withUsername("test")
                    .withPassword("test");

    @DynamicPropertySource
    static void configureDatabase(DynamicPropertyRegistry registry) {
        registry.add("spring.datasource.url", postgres::getJdbcUrl);
        registry.add("spring.datasource.username", postgres::getUsername);
        registry.add("spring.datasource.password", postgres::getPassword);
    }

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ObjectMapper objectMapper;

    @Autowired
    private JdbcTemplate jdbcTemplate;

    @BeforeEach
    void clearDatabase() {
        jdbcTemplate.update("DELETE FROM flowsheets WHERE is_example = FALSE");
    }

    @Test
    void createsLoadsAndSolvesMixerFlowsheet() throws Exception {
        String id = createMixerFlowsheet();

        assertEquals(
                1L,
                jdbcTemplate.queryForObject(
                        "SELECT COUNT(*) FROM flowsheets WHERE is_example = FALSE",
                        Long.class
                )
        );

        mockMvc.perform(get("/flowsheets/{id}", id))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.id").value(id))
                .andExpect(jsonPath("$.name").value("Integration mixer"));

        mockMvc.perform(post("/flowsheets/{id}/solve", id))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("SOLVED"))
                .andExpect(jsonPath("$.iterations").value(0))
                .andExpect(jsonPath("$.residual").value(0.0))
                .andExpect(jsonPath("$.streams[2].totalFlow").value(150.0));
    }

    @Test
    void publicLibraryStartsWithNamedReactorSeparatorAndRecycleExamples()
            throws Exception {
        MvcResult result = mockMvc.perform(get("/flowsheets"))
                .andExpect(status().isOk())
                .andReturn();

        JsonNode flowsheets = objectMapper.readTree(
                result.getResponse().getContentAsString()
        );

        assertTrue(flowsheets.isArray());
        assertEquals(3, flowsheets.size());
        String summaries = flowsheets.toString();
        assertTrue(summaries.contains("Example: Reactor"));
        assertTrue(summaries.contains("Example: Separator"));
        assertTrue(summaries.contains("Example: Recycle"));
        for (JsonNode summary : flowsheets) {
            assertTrue(summary.path("example").asBoolean());
            assertFalse(summary.path("name").asText().isBlank());
        }

        for (String exampleId : new String[] {
                "00000000-0000-4000-8000-000000000001",
                "00000000-0000-4000-8000-000000000002",
                "00000000-0000-4000-8000-000000000003"
        }) {
            mockMvc.perform(post("/flowsheets/{id}/solve", exampleId))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.status").value("SOLVED"));
        }

        mockMvc.perform(put(
                        "/flowsheets/{id}",
                        "00000000-0000-4000-8000-000000000001"
                )

                        .contentType(MediaType.APPLICATION_JSON)
                        .content(saveFlowsheetRequestBody(
                                "Example edit attempt",
                                mixerFlowsheetRequestBody()
                        )))
                .andExpect(status().isConflict());
        mockMvc.perform(delete(
                        "/flowsheets/{id}",
                        "00000000-0000-4000-8000-000000000001"
                ))
                .andExpect(status().isConflict());
    }

    @Test
    void listsSavedFlowsheetsWithIdsAndCreationTimes() throws Exception {
        String firstId = createMixerFlowsheet();
        String secondId = createMixerFlowsheet();

        MvcResult result = mockMvc.perform(get("/flowsheets"))
                .andExpect(status().isOk())
                .andReturn();

        JsonNode flowsheets = objectMapper.readTree(
                result.getResponse().getContentAsString()
        );

        assertTrue(flowsheets.isArray());
        assertEquals(5, flowsheets.size());

        boolean foundFirst = false;
        boolean foundSecond = false;

        for (JsonNode summary : flowsheets) {
            String id = summary.path("id").asText();

            foundFirst |= firstId.equals(id);
            foundSecond |= secondId.equals(id);

            assertFalse(id.isBlank(), "Each summary should have an ID");
            assertFalse(
                    summary.path("name").asText().isBlank(),
                    "Each summary should have a readable name"
            );
            assertNotNull(
                    summary.get("createdAt"),
                    "Each summary should have createdAt"
            );
            assertTrue(
                    summary.get("createdAt").isTextual(),
                    "createdAt should be serialized as a timestamp string"
            );
            assertFalse(
                    summary.get("createdAt").asText().isBlank(),
                    "createdAt should not be blank"
            );
        }

        assertTrue(foundFirst, "The list should include the first saved flowsheet");
        assertTrue(foundSecond, "The list should include the second saved flowsheet");
    }

    @Test
    void anyoneCanCreateUpdateAndDeletePublicFlowsheets() throws Exception {
        String id = createMixerFlowsheet();
        String updatedBody = saveFlowsheetRequestBody(
                "Publicly updated mixer",
                mixerFlowsheetRequestBody()
                        .replace("\"totalFlow\": 100.0", "\"totalFlow\": 200.0")
        );

        mockMvc.perform(get("/flowsheets"))
                .andExpect(status().isOk());
        mockMvc.perform(get("/flowsheets/{id}", id))
                .andExpect(status().isOk());
        mockMvc.perform(post("/flowsheets/{id}/solve", id))
                .andExpect(status().isOk());

        mockMvc.perform(put("/flowsheets/{id}", id)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(updatedBody))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.name").value("Publicly updated mixer"))
                .andExpect(jsonPath("$.flowsheet.units[0].params.totalFlow")
                        .value(200.0));

        mockMvc.perform(delete("/flowsheets/{id}", id))
                .andExpect(status().isNoContent());
        mockMvc.perform(get("/flowsheets/{id}", id))
                .andExpect(status().isNotFound());
    }

    @Test
    void returnsStructuredNotFoundForUnknownId() throws Exception {
        String unknownId = UUID.randomUUID().toString();

        mockMvc.perform(get("/flowsheets/{id}", unknownId))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.status").value(404))
                .andExpect(jsonPath("$.error").value("Not Found"))
                .andExpect(jsonPath("$.path").value("/flowsheets/" + unknownId));
    }

    @Test
    void updatesExistingFlowsheetInPlaceWithoutCreatingAnotherRow() throws Exception {
        String id = createMixerFlowsheet();
        String updatedBody = saveFlowsheetRequestBody(
                "Renamed mixer snapshot",
                mixerFlowsheetRequestBody()
                        .replace("\"totalFlow\": 100.0", "\"totalFlow\": 200.0")
        );

        mockMvc.perform(put("/flowsheets/{id}", id)

                        .contentType(MediaType.APPLICATION_JSON)
                        .content(updatedBody))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.id").value(id))
                .andExpect(jsonPath("$.name").value("Renamed mixer snapshot"))
                .andExpect(jsonPath("$.flowsheet.units[0].params.totalFlow")
                        .value(200.0));

        mockMvc.perform(get("/flowsheets/{id}", id))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.flowsheet.units[0].params.totalFlow")
                        .value(200.0));

        assertEquals(
                1L,
                jdbcTemplate.queryForObject(
                        "SELECT COUNT(*) FROM flowsheets WHERE is_example = FALSE",
                        Long.class
                ),
                "An in-place update must not create another flowsheet row"
        );
    }

    @Test
    void returnsStructuredNotFoundForUpdatingUnknownId() throws Exception {
        String unknownId = UUID.randomUUID().toString();

        mockMvc.perform(put("/flowsheets/{id}", unknownId)

                        .contentType(MediaType.APPLICATION_JSON)
                        .content(saveFlowsheetRequestBody(
                                "Unknown update",
                                mixerFlowsheetRequestBody()
                        )))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.status").value(404))
                .andExpect(jsonPath("$.error").value("Not Found"))
                .andExpect(jsonPath("$.message")
                        .value("Flowsheet not found: " + unknownId))
                .andExpect(jsonPath("$.path").value("/flowsheets/" + unknownId));
    }

    @Test
    void deletesExistingFlowsheetAndReturnsNoContent() throws Exception {
        String id = createMixerFlowsheet();

        mockMvc.perform(delete("/flowsheets/{id}", id))
                .andExpect(status().isNoContent());

        assertEquals(
                0L,
                jdbcTemplate.queryForObject(
                        "SELECT COUNT(*) FROM flowsheets WHERE is_example = FALSE",
                        Long.class
                ),
                "Deleting a flowsheet should remove its database row"
        );

        mockMvc.perform(get("/flowsheets/{id}", id))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.status").value(404));
    }

    @Test
    void returnsStructuredNotFoundForDeletingUnknownId() throws Exception {
        String unknownId = UUID.randomUUID().toString();

        mockMvc.perform(delete("/flowsheets/{id}", unknownId))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.status").value(404))
                .andExpect(jsonPath("$.error").value("Not Found"))
                .andExpect(jsonPath("$.message")
                        .value("Flowsheet not found: " + unknownId))
                .andExpect(jsonPath("$.path").value("/flowsheets/" + unknownId));
    }

    @Test
    void returnsStructuredBadRequestForDuplicateUnitIds() throws Exception {
        String invalidBody = """
                {
                  "components": [{"id": "A", "name": "A"}],
                  "units": [
                    {"id": "U1", "type": "FEED",
                     "params": {"totalFlow": 10.0, "moleFractions": [1.0]}},
                    {"id": "U1", "type": "PRODUCT", "params": {}}
                  ],
                  "streams": []
                }
                """;

        mockMvc.perform(post("/flowsheets")

                        .contentType(MediaType.APPLICATION_JSON)
                        .content(saveFlowsheetRequestBody("Duplicate units", invalidBody)))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.status").value(400))
                .andExpect(jsonPath("$.error").value("Bad Request"))
                .andExpect(jsonPath("$.message").value("Duplicate unit ID: U1"))
                .andExpect(jsonPath("$.path").value("/flowsheets"));
    }

    @Test
    void createsPersistsAndSolvesRecyclePurgeFlowsheet() throws Exception {
        MvcResult createResult = mockMvc.perform(post("/flowsheets")

                        .contentType(MediaType.APPLICATION_JSON)
                        .content(saveFlowsheetRequestBody(
                                "Recycle-purge integration",
                                recyclePurgeFlowsheetRequestBody()
                        )))
                .andExpect(status().isCreated())
                .andReturn();

        JsonNode created = objectMapper.readTree(
                createResult.getResponse().getContentAsString()
        );
        String id = created.path("id").asText();

        assertFalse(id.isBlank(), "The created flowsheet should have an ID");
        assertEquals(
                1L,
                jdbcTemplate.queryForObject(
                        "SELECT COUNT(*) FROM flowsheets WHERE is_example = FALSE",
                        Long.class
                ),
                "The cyclic flowsheet should be persisted"
        );

        MvcResult solveResult = mockMvc.perform(post("/flowsheets/{id}/solve", id))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("SOLVED"))
                .andReturn();

        JsonNode solved = objectMapper.readTree(
                solveResult.getResponse().getContentAsString()
        );

        assertEquals(id, solved.path("flowsheetId").asText());
        assertTrue(solved.path("iterations").asInt() > 0);
        assertTrue(Double.isFinite(solved.path("residual").asDouble()));
        assertTrue(solved.path("residual").asDouble() <= 1e-10);
        assertComponentFlows(solved, "S_RECYCLE", 900.0 / 11.0, 0.0, 90.0);
        assertComponentFlows(solved, "S_MIXED", 2000.0 / 11.0, 0.0, 100.0);
        assertComponentFlows(
                solved,
                "S_EFFLUENT",
                1000.0 / 11.0,
                1000.0 / 11.0,
                100.0
        );
        assertComponentFlows(solved, "S_B_PRODUCT", 0.0, 1000.0 / 11.0, 0.0);
        assertComponentFlows(solved, "S_PURGE", 100.0 / 11.0, 0.0, 10.0);
    }

    @Test
    void returnsStructuredUnprocessableEntityWhenRecycleDoesNotConverge()
            throws Exception {
        MvcResult createResult = mockMvc.perform(post("/flowsheets")

                        .contentType(MediaType.APPLICATION_JSON)
                        .content(saveFlowsheetRequestBody(
                                "Non-converging recycle",
                                nonConvergingRecycleFlowsheetRequestBody()
                        )))
                .andExpect(status().isCreated())
                .andReturn();

        JsonNode created = objectMapper.readTree(
                createResult.getResponse().getContentAsString()
        );
        String id = created.path("id").asText();
        assertFalse(id.isBlank(), "The created flowsheet should have an ID");

        MvcResult solveResult = mockMvc.perform(post("/flowsheets/{id}/solve", id))
                .andExpect(status().is(422))
                .andReturn();

        JsonNode error = objectMapper.readTree(
                solveResult.getResponse().getContentAsString()
        );

        assertEquals(422, error.path("status").asInt());
        assertEquals("Unprocessable Entity", error.path("error").asText());
        assertTrue(error.path("message").asText().contains(
                "Recycle calculation did not converge after 1000 iterations"
        ));
        assertEquals("/flowsheets/" + id + "/solve", error.path("path").asText());
    }

    private void assertComponentFlows(
            JsonNode solveResponse,
            String streamId,
            double... expectedComponentFlows
    ) {
        JsonNode matchingStream = null;
        for (JsonNode stream : solveResponse.path("streams")) {
            if (streamId.equals(stream.path("id").asText())) {
                matchingStream = stream;
                break;
            }
        }

        assertNotNull(matchingStream, "Missing solved stream " + streamId);
        JsonNode moleFractions = matchingStream.path("moleFractions");
        assertTrue(
                moleFractions.isArray(),
                "Stream " + streamId + " should include mole fractions"
        );
        assertEquals(
                expectedComponentFlows.length,
                moleFractions.size(),
                "Stream " + streamId + " should include one fraction per component"
        );

        double totalFlow = matchingStream.path("totalFlow").asDouble();
        for (int index = 0; index < expectedComponentFlows.length; index++) {
            double actualComponentFlow =
                    totalFlow * moleFractions.get(index).asDouble();
            assertEquals(
                    expectedComponentFlows[index],
                    actualComponentFlow,
                    1e-7,
                    "Unexpected component flow for " + streamId
                            + " at component index " + index
            );
        }
    }

    private String createMixerFlowsheet() throws Exception {
        MvcResult result = mockMvc.perform(post("/flowsheets")

                        .contentType(MediaType.APPLICATION_JSON)
                        .content(saveFlowsheetRequestBody(
                                "Integration mixer",
                                mixerFlowsheetRequestBody()
                        )))
                .andExpect(status().isCreated())
                .andReturn();

        JsonNode created = objectMapper.readTree(
                result.getResponse().getContentAsString()
        );

        return created.get("id").asText();
    }

    private String saveFlowsheetRequestBody(String name, String flowsheetJson) {
        return "{\"name\":\"" + name + "\",\"flowsheet\":"
                + flowsheetJson + "}";
    }

    private String mixerFlowsheetRequestBody() {
        return """
                {
                  "components": [
                    {"id": "A", "name": "A"},
                    {"id": "B", "name": "B"}
                  ],
                  "units": [
                    {"id": "F1", "type": "FEED",
                     "params": {"totalFlow": 100.0, "moleFractions": [0.6, 0.4]}},
                    {"id": "F2", "type": "FEED",
                     "params": {"totalFlow": 50.0, "moleFractions": [0.2, 0.8]}},
                    {"id": "M1", "type": "MIXER", "params": {}},
                    {"id": "P1", "type": "PRODUCT", "params": {}}
                  ],
                  "streams": [
                    {"id": "S_F1_M1", "fromUnitId": "F1", "toUnitId": "M1"},
                    {"id": "S_F2_M1", "fromUnitId": "F2", "toUnitId": "M1"},
                    {"id": "S_M1_P1", "fromUnitId": "M1", "toUnitId": "P1"}
                  ]
                }
                """;
    }

    private String recyclePurgeFlowsheetRequestBody() {
        return """
                {
                  "components": [
                    {"id": "A", "name": "A"},
                    {"id": "B", "name": "B"},
                    {"id": "I", "name": "Inert"}
                  ],
                  "units": [
                    {"id": "F1", "type": "FEED",
                     "params": {
                       "totalFlow": 110.0,
                       "moleFractions": [0.9090909090909091, 0.0, 0.09090909090909091]
                     }},
                    {"id": "M1", "type": "MIXER", "params": {}},
                    {"id": "R1", "type": "REACTOR",
                     "params": {
                       "basisComponent": "A",
                       "stoichiometry": [-1.0, 1.0, 0.0],
                       "conversion": 0.5
                     }},
                    {"id": "SEP1", "type": "SEPARATOR",
                     "params": {
                       "componentRecoveryByOutlet": {
                         "S_A_INERT": [1.0, 0.0, 1.0],
                         "S_B_PRODUCT": [0.0, 1.0, 0.0]
                       }
                     }},
                    {"id": "SP1", "type": "SPLITTER",
                     "params": {
                       "splitFractions": {
                         "S_RECYCLE": 0.9,
                         "S_PURGE": 0.1
                       }
                     }},
                    {"id": "P_B", "type": "PRODUCT", "params": {}},
                    {"id": "P_PURGE", "type": "PRODUCT", "params": {}}
                  ],
                  "streams": [
                    {"id": "S_FRESH", "fromUnitId": "F1", "toUnitId": "M1"},
                    {"id": "S_RECYCLE", "fromUnitId": "SP1", "toUnitId": "M1"},
                    {"id": "S_MIXED", "fromUnitId": "M1", "toUnitId": "R1"},
                    {"id": "S_EFFLUENT", "fromUnitId": "R1", "toUnitId": "SEP1"},
                    {"id": "S_A_INERT", "fromUnitId": "SEP1", "toUnitId": "SP1"},
                    {"id": "S_B_PRODUCT", "fromUnitId": "SEP1", "toUnitId": "P_B"},
                    {"id": "S_PURGE", "fromUnitId": "SP1", "toUnitId": "P_PURGE"}
                  ]
                }
                """;
    }

    private String nonConvergingRecycleFlowsheetRequestBody() {
        return """
                {
                  "components": [
                    {"id": "A", "name": "A"},
                    {"id": "B", "name": "B"}
                  ],
                  "units": [
                    {"id": "F1", "type": "FEED",
                     "params": {"totalFlow": 1.0, "moleFractions": [1.0, 0.0]}},
                    {"id": "M1", "type": "MIXER", "params": {}},
                    {"id": "R1", "type": "REACTOR",
                     "params": {
                       "basisComponent": "A",
                       "stoichiometry": [-1.0, 2.0],
                       "conversion": 1.0
                     }},
                    {"id": "R2", "type": "REACTOR",
                     "params": {
                       "basisComponent": "B",
                       "stoichiometry": [2.0, -1.0],
                       "conversion": 1.0
                     }},
                    {"id": "SP1", "type": "SPLITTER",
                     "params": {
                       "splitFractions": {
                         "S_RECYCLE": 0.5,
                         "S_PURGE": 0.5
                       }
                     }},
                    {"id": "P1", "type": "PRODUCT", "params": {}}
                  ],
                  "streams": [
                    {"id": "S_FRESH", "fromUnitId": "F1", "toUnitId": "M1"},
                    {"id": "S_RECYCLE", "fromUnitId": "SP1", "toUnitId": "M1"},
                    {"id": "S_MIXED", "fromUnitId": "M1", "toUnitId": "R1"},
                    {"id": "S_R1_R2", "fromUnitId": "R1", "toUnitId": "R2"},
                    {"id": "S_R2_SP1", "fromUnitId": "R2", "toUnitId": "SP1"},
                    {"id": "S_PURGE", "fromUnitId": "SP1", "toUnitId": "P1"}
                  ]
                }
                """;
    }
}
