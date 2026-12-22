package com.example.flowsheet.api.dto;

import java.time.OffsetDateTime;

public record FlowsheetSummary(String id, OffsetDateTime createdAt) {
}