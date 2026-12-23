package com.example.flowsheet.api.controller;

import com.example.flowsheet.api.dto.FlowsheetResponse;
import com.example.flowsheet.api.dto.FlowsheetSummary;
import com.example.flowsheet.api.dto.SaveFlowsheetRequest;
import com.example.flowsheet.api.dto.SolveResponse;
import com.example.flowsheet.api.dto.StreamResult;
import com.example.flowsheet.api.repository.PostgresFlowsheetRepository;
import com.example.flowsheet.api.repository.StoredFlowsheet;
import com.example.flowsheet.solver.FlowsheetSolver;
import com.example.flowsheet.solver.SolveResult;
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

import static org.springframework.http.HttpStatus.CONFLICT;
import static org.springframework.http.HttpStatus.NOT_FOUND;

@RestController
@RequestMapping("/flowsheets")
public class FlowsheetController {

    private static final int MAX_NAME_LENGTH = 80;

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
            @RequestBody SaveFlowsheetRequest request
    ) {
        if (request == null) {
            throw new IllegalArgumentException("Save request is required");
        }
        String name = validateName(request.name());
        Flowsheet flowsheet = requireFlowsheet(request.flowsheet());
        validator.validate(flowsheet);

        String id = repository.save(name, flowsheet);
        FlowsheetResponse response =
                new FlowsheetResponse(id, name, false, flowsheet);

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
        StoredFlowsheet stored = findFlowsheet(id);
        return toResponse(stored);
    }

    /** Replaces a public saved flowsheet while preserving its ID and creation time. */
    @PutMapping("/{id}")
    public ResponseEntity<FlowsheetResponse> update(
            @PathVariable("id") String id,
            @RequestBody SaveFlowsheetRequest request
    ) {
        StoredFlowsheet stored = findFlowsheet(id);
        rejectExampleMutation(stored);
        if (request == null) {
            throw new IllegalArgumentException("Save request is required");
        }

        String name = validateName(request.name());
        Flowsheet flowsheet = requireFlowsheet(request.flowsheet());
        validator.validate(flowsheet);

        if (!repository.update(id, name, flowsheet)) {
            throw flowsheetNotFound(id);
        }

        return ResponseEntity.ok(
                new FlowsheetResponse(id, name, false, flowsheet)
        );
    }

    /** Deletes one user-owned flowsheet. The operation is not an upsert. */
    @DeleteMapping("/{id}")
    public ResponseEntity<Void> delete(@PathVariable("id") String id) {
        StoredFlowsheet stored = findFlowsheet(id);
        rejectExampleMutation(stored);

        if (!repository.deleteById(id)) {
            throw flowsheetNotFound(id);
        }

        return ResponseEntity.noContent().build();
    }

    @PostMapping("/{id}/solve")
    public SolveResponse solve(@PathVariable("id") String id) {
        StoredFlowsheet stored = findFlowsheet(id);
        Flowsheet flowsheet = stored.flowsheet();

        SolveResult solveResult = solver.solveDetailed(flowsheet);
        Map<String, StreamState> states = solveResult.streamStates();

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

        return new SolveResponse(
                id,
                "SOLVED",
                solveResult.iterations(),
                solveResult.residual(),
                results
        );
    }

    private StoredFlowsheet findFlowsheet(String id) {
        return repository.findById(id)
                .orElseThrow(() -> flowsheetNotFound(id));
    }

    private FlowsheetResponse toResponse(StoredFlowsheet stored) {
        return new FlowsheetResponse(
                stored.id(),
                stored.name(),
                stored.example(),
                stored.flowsheet()
        );
    }

    private String validateName(String rawName) {
        String name = rawName == null ? "" : rawName.trim();
        if (name.isEmpty()) {
            throw new IllegalArgumentException("Flowsheet name is required");
        }
        if (name.length() > MAX_NAME_LENGTH) {
            throw new IllegalArgumentException(
                    "Flowsheet name must be " + MAX_NAME_LENGTH + " characters or fewer"
            );
        }
        return name;
    }

    private Flowsheet requireFlowsheet(Flowsheet flowsheet) {
        if (flowsheet == null) {
            throw new IllegalArgumentException("Flowsheet data is required");
        }
        return flowsheet;
    }

    private void rejectExampleMutation(StoredFlowsheet stored) {
        if (stored.example()) {
            throw new ResponseStatusException(
                    CONFLICT,
                    "Example flowsheets are read-only. Save a copy to edit them."
            );
        }
    }

    private ResponseStatusException flowsheetNotFound(String id) {
        return new ResponseStatusException(
                NOT_FOUND,
                "Flowsheet not found: " + id
        );
    }
}
