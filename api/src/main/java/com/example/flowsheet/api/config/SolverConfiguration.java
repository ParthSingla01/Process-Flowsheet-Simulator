package com.example.flowsheet.api.config;

import com.example.flowsheet.solver.FlowsheetSolver;
import com.example.flowsheet.solver.validation.FlowsheetValidator;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

@Configuration
public class SolverConfiguration {

    @Bean
    public FlowsheetSolver flowsheetSolver() {
        return new FlowsheetSolver();
    }

    @Bean
    public FlowsheetValidator flowsheetValidator() {
        return new FlowsheetValidator();
    }
}