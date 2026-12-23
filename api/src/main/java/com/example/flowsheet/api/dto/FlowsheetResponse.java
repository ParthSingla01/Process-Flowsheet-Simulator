package com.example.flowsheet.api.dto;

import com.example.flowsheet.solver.model.Flowsheet;

public record FlowsheetResponse(
        String id,
        String name,
        boolean example,
        Flowsheet flowsheet
) {
}
