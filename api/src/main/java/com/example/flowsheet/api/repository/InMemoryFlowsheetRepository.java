package com.example.flowsheet.api.repository;

import com.example.flowsheet.solver.model.Flowsheet;
import org.springframework.stereotype.Repository;

import java.util.Optional;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ConcurrentMap;

@Repository
public class InMemoryFlowsheetRepository {

    private final ConcurrentMap<String, Flowsheet> flowsheets =
            new ConcurrentHashMap<>();

    public String save(Flowsheet flowsheet) {
        String id = UUID.randomUUID().toString();
        flowsheets.put(id, flowsheet);
        return id;
    }

    public Optional<Flowsheet> findById(String id) {
        return Optional.ofNullable(flowsheets.get(id));
    }
}