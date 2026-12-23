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

    public String save(String name, Flowsheet flowsheet) {
        UUID id = UUID.randomUUID();
        String json = serialize(flowsheet);

        jdbcTemplate.update(
                """
                INSERT INTO flowsheets (id, name, flowsheet)
                VALUES (?, ?, CAST(? AS jsonb))
                """,
                id,
                name,
                json
        );

        return id.toString();
    }

    /**
     * Replaces a public saved flowsheet without changing its ID or
     * created_at. Example records are intentionally immutable.
     *
     * @return true if a non-example flowsheet with this ID was updated
     */
    public boolean update(String id, String name, Flowsheet flowsheet) {
        UUID uuid = parseId(id);
        String json = serialize(flowsheet);

        return jdbcTemplate.update(
                """
                UPDATE flowsheets
                SET name = ?, flowsheet = CAST(? AS jsonb)
                WHERE id = ? AND is_example = FALSE
                """,
                name,
                json,
                uuid
        ) > 0;
    }

    /**
     * @return true if a non-example public flowsheet with this ID was deleted
     */
    public boolean deleteById(String id) {
        UUID uuid = parseId(id);
        return jdbcTemplate.update(
                "DELETE FROM flowsheets WHERE id = ? AND is_example = FALSE",
                uuid
        ) > 0;
    }

    public List<FlowsheetSummary> findAll() {
        return jdbcTemplate.query(
                """
                SELECT id, name, created_at, is_example
                FROM flowsheets
                ORDER BY is_example DESC, name ASC, created_at DESC, id DESC
                """,
                (resultSet, rowNumber) -> new FlowsheetSummary(
                        resultSet.getObject("id", UUID.class).toString(),
                        resultSet.getString("name"),
                        resultSet.getObject("created_at", OffsetDateTime.class),
                        resultSet.getBoolean("is_example")
                )
        );
    }

    public Optional<StoredFlowsheet> findById(String id) {
        UUID uuid = parseId(id);

        List<StoredFlowsheet> rows = jdbcTemplate.query(
                """
                SELECT id, name, is_example, flowsheet::text AS flowsheet_json
                FROM flowsheets
                WHERE id = ?
                """,
                (resultSet, rowNumber) -> new StoredFlowsheet(
                        resultSet.getObject("id", UUID.class).toString(),
                        resultSet.getString("name"),
                        resultSet.getBoolean("is_example"),
                        deserialize(resultSet.getString("flowsheet_json"))
                ),
                uuid
        );

        return rows.stream().findFirst();
    }

    private Flowsheet deserialize(String json) {
        try {
            return objectMapper.readValue(json, Flowsheet.class);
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
