package com.example.flowsheet.api.repository;

import com.example.flowsheet.api.dto.FlowsheetSummary;
import com.example.flowsheet.solver.model.Flowsheet;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

import java.time.OffsetDateTime;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

@Repository
public class PostgresFlowsheetRepository {

    private final JdbcTemplate jdbcTemplate;
    private final ObjectMapper objectMapper;

    public PostgresFlowsheetRepository(
            JdbcTemplate jdbcTemplate,
            ObjectMapper objectMapper
    ) {
        this.jdbcTemplate = jdbcTemplate;
        this.objectMapper = objectMapper;
    }

    public String save(Flowsheet flowsheet) {
        UUID id = UUID.randomUUID();
        String json = serialize(flowsheet);

        jdbcTemplate.update(
                "INSERT INTO flowsheets (id, flowsheet) VALUES (?, CAST(? AS jsonb))",
                id,
                json
        );

        return id.toString();
    }

    /**
     * Replaces the stored flowsheet JSON without changing its ID or created_at.
     *
     * @return true if a saved flowsheet with this ID was updated
     */
    public boolean update(String id, Flowsheet flowsheet) {
        UUID uuid = parseId(id);
        String json = serialize(flowsheet);

        return jdbcTemplate.update(
                "UPDATE flowsheets SET flowsheet = CAST(? AS jsonb) WHERE id = ?",
                json,
                uuid
        ) > 0;
    }

    /**
     * @return true if a saved flowsheet with this ID was deleted
     */
    public boolean deleteById(String id) {
        UUID uuid = parseId(id);
        return jdbcTemplate.update(
                "DELETE FROM flowsheets WHERE id = ?",
                uuid
        ) > 0;
    }

    public List<FlowsheetSummary> findAll() {
        return jdbcTemplate.query(
                """
                SELECT id, created_at
                FROM flowsheets
                ORDER BY created_at DESC, id DESC
                """,
                (resultSet, rowNumber) -> new FlowsheetSummary(
                        resultSet.getObject("id", UUID.class).toString(),
                        resultSet.getObject("created_at", OffsetDateTime.class)
                )
        );
    }

    public Optional<Flowsheet> findById(String id) {
        UUID uuid = parseId(id);

        List<String> jsonRows = jdbcTemplate.query(
                "SELECT flowsheet::text FROM flowsheets WHERE id = ?",
                (resultSet, rowNumber) -> resultSet.getString(1),
                uuid
        );

        if (jsonRows.isEmpty()) {
            return Optional.empty();
        }

        try {
            return Optional.of(
                    objectMapper.readValue(jsonRows.get(0), Flowsheet.class)
            );
        } catch (JsonProcessingException exception) {
            throw new IllegalStateException("Could not deserialize flowsheet", exception);
        }
    }

    private String serialize(Flowsheet flowsheet) {
        try {
            return objectMapper.writeValueAsString(flowsheet);
        } catch (JsonProcessingException exception) {
            throw new IllegalStateException("Could not serialize flowsheet", exception);
        }
    }

    private UUID parseId(String id) {
        try {
            return UUID.fromString(id);
        } catch (IllegalArgumentException exception) {
            throw new IllegalArgumentException(
                    "Invalid flowsheet ID: " + id,
                    exception
            );
        }
    }
}
