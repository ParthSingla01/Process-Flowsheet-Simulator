package com.example.flowsheet.api.controller;

import com.example.flowsheet.api.dto.FlowsheetResponse;
import com.example.flowsheet.api.dto.SolveResponse;
import com.example.flowsheet.api.dto.StreamResult;
import com.example.flowsheet.api.repository.InMemoryFlowsheetRepository;
import com.example.flowsheet.solver.model.Flowsheet;
import com.example.flowsheet.solver.FlowsheetSolver;
import com.example.flowsheet.solver.model.StreamState;
import com.example.flowsheet.solver.validation.FlowsheetValidator;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

import java.net.URI;
import java.util.List;
import java.util.Map;

import static org.springframework.http.HttpStatus.NOT_FOUND;

@RestController
@RequestMapping("/flowsheets")
public class FlowsheetController {

    private final InMemoryFlowsheetRepository repository;
    private final FlowsheetValidator validator;
    private final FlowsheetSolver solver;

    public FlowsheetController(
            InMemoryFlowsheetRepository repository,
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

    @GetMapping("/{id}")
    public FlowsheetResponse get(@PathVariable("id") String id) {
        Flowsheet flowsheet = repository.findById(id)
                .orElseThrow(() -> new ResponseStatusException(
                        NOT_FOUND, "Flowsheet not found: " + id
                ));

        return new FlowsheetResponse(id, flowsheet);
    }

    @PostMapping("/{id}/solve")
    public SolveResponse solve(@PathVariable("id") String id) {
        Flowsheet flowsheet = repository.findById(id)
                .orElseThrow(() -> new ResponseStatusException(
                        NOT_FOUND, "Flowsheet not found: " + id
                ));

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
}