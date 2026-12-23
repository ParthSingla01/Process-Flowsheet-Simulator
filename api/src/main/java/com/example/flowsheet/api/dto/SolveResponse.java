package com.example.flowsheet.api.dto;

import java.util.List;

public record SolveResponse(
        String flowsheetId,
        String status,
        int iterations,
        double residual,
        List<StreamResult> streams
) {
}
