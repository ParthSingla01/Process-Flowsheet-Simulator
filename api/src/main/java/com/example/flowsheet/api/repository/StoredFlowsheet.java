package com.example.flowsheet.api.repository;

import com.example.flowsheet.solver.model.Flowsheet;

public record StoredFlowsheet(
        String id,
        String name,
        boolean example,
        Flowsheet flowsheet
) {
}
