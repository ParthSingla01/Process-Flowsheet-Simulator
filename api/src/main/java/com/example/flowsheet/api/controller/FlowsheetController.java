package com.example.flowsheet.api.controller;

import com.example.flowsheet.api.dto.FlowsheetResponse;
import com.example.flowsheet.api.dto.FlowsheetSummary;
import com.example.flowsheet.api.dto.SolveResponse;
import com.example.flowsheet.api.dto.StreamResult;
import com.example.flowsheet.api.repository.PostgresFlowsheetRepository;
import com.example.flowsheet.solver.FlowsheetSolver;
import com.example.flowsheet.solver.model.Flowsheet;
import com.example.flowsheet.solver.model.StreamState;
import com.example.flowsheet.solver.validation.FlowsheetValidator;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

import java.net.URI;
import java.util.List;
import java.util.Map;

import static org.springframework.http.HttpStatus.NOT_FOUND;

@RestController
@RequestMapping("/flowsheets")
public class FlowsheetController {

    private final PostgresFlowsheetRepository repository;
    private final FlowsheetValidator validator;
    private final FlowsheetSolver solver;

    public FlowsheetController(
            PostgresFlowsheetRepository repository,
            FlowsheetValidator validator,
            FlowsheetSolver solver
    ) {
        this.repository = repository;
        this.validator = validator;
        this.solver = solver;
    }

    @PostMapping
    public ResponseEntity<FlowsheetResponse> create(
            @RequestBody Flowsheet flowsheet
    ) {
        validator.validate(flowsheet);

        String id = repository.save(flowsheet);
        FlowsheetResponse response = new FlowsheetResponse(id, flowsheet);

        return ResponseEntity
                .created(URI.create("/flowsheets/" + id))
                .body(response);
    }

    @GetMapping
    public List<FlowsheetSummary> list() {
        return repository.findAll();
    }

    @GetMapping("/{id}")
    public FlowsheetResponse get(@PathVariable("id") String id) {
        Flowsheet flowsheet = repository.findById(id)
                .orElseThrow(() -> flowsheetNotFound(id));

        return new FlowsheetResponse(id, flowsheet);
    }

    /** Replaces the stored flowsheet while preserving its ID and creation time. */
    @PutMapping("/{id}")
    public ResponseEntity<FlowsheetResponse> update(
            @PathVariable("id") String id,
            @RequestBody Flowsheet flowsheet
    ) {
        validator.validate(flowsheet);

        if (!repository.update(id, flowsheet)) {
            throw flowsheetNotFound(id);
        }

        return ResponseEntity.ok(new FlowsheetResponse(id, flowsheet));
    }

    /** Deletes one saved flowsheet. The operation is not an upsert. */
    @DeleteMapping("/{id}")
    public ResponseEntity<Void> delete(@PathVariable("id") String id) {
        if (!repository.deleteById(id)) {
            throw flowsheetNotFound(id);
        }

        return ResponseEntity.noContent().build();
    }

    @PostMapping("/{id}/solve")
    public SolveResponse solve(@PathVariable("id") String id) {
        Flowsheet flowsheet = repository.findById(id)
                .orElseThrow(() -> flowsheetNotFound(id));

        Map<String, StreamState> states = solver.solve(flowsheet);

        List<StreamResult> results = flowsheet.streams().stream()
                .map(stream -> {
                    StreamState state = states.get(stream.id());
                    if (state == null) {
                        throw new IllegalStateException(
                                "No calculated state for stream " + stream.id()
                        );
                    }

                    return new StreamResult(
                            stream.id(),
                            stream.fromUnitId(),
                            stream.toUnitId(),
                            state.totalFlow(),
                            state.moleFractions().orElse(null)
                    );
                })
                .toList();

        return new SolveResponse(id, "SOLVED", results);
    }

    private ResponseStatusException flowsheetNotFound(String id) {
        return new ResponseStatusException(
                NOT_FOUND,
                "Flowsheet not found: " + id
        );
    }
}
