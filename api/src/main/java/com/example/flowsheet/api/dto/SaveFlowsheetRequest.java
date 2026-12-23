package com.example.flowsheet.api.dto;

import com.example.flowsheet.solver.model.Flowsheet;

public record SaveFlowsheetRequest(String name, Flowsheet flowsheet) {
}
