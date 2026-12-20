package com.example.flowsheet.solver.unit;

import com.example.flowsheet.solver.model.StreamState;

import java.util.ArrayList;
import java.util.List;

public final class MixerModel {

    public StreamState calculate(List<StreamState> inletStreams) {
        if (inletStreams == null || inletStreams.size() < 2) {
            throw new IllegalArgumentException("Mixer requires at least 2 inlet streams");
        }

        for (StreamState inlet : inletStreams) {
            if (inlet == null) {
                throw new IllegalArgumentException("Mixer inlet streams must not be null");
            }
        }

        int componentCount = inletStreams.get(0).componentMolarFlows().size();
        if (componentCount == 0) {
            throw new IllegalArgumentException("Mixer streams must contain components");
        }

        double[] totals = new double[componentCount];

        for (StreamState inlet : inletStreams) {
            if (inlet.componentMolarFlows().size() != componentCount) {
                throw new IllegalArgumentException(
                        "Mixer inlet streams must have the same number of components"
                );
            }

            for (int i = 0; i < componentCount; i++) {
                totals[i] += inlet.componentMolarFlows().get(i);
            }
        }

        List<Double> outputFlows = new ArrayList<>(componentCount);
        for (double total : totals) {
            outputFlows.add(total);
        }

        return new StreamState(outputFlows);
    }
}