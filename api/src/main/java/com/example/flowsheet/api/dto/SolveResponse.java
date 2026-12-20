package com.example.flowsheet.api.dto;

import java.util.List;

public record SolveResponse(
        String flowsheetId,
        String status,
        List<StreamResult> streams
) {
}