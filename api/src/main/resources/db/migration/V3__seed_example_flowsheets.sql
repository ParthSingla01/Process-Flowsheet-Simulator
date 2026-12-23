INSERT INTO flowsheets (id, name, is_example, flowsheet) VALUES
(
    '00000000-0000-4000-8000-000000000001',
    'Example: Reactor — A to B',
    TRUE,
    $reactor$
    {
      "components": [
        {"id": "A", "name": "A"},
        {"id": "B", "name": "B"}
      ],
      "units": [
        {"id": "F1", "type": "FEED", "params": {"totalFlow": 100.0, "moleFractions": [1.0, 0.0]}},
        {"id": "R1", "type": "REACTOR", "params": {"basisComponent": "A", "stoichiometry": [-1.0, 1.0], "conversion": 0.5}},
        {"id": "P1", "type": "PRODUCT", "params": {}}
      ],
      "streams": [
        {"id": "S_FEED", "fromUnitId": "F1", "toUnitId": "R1"},
        {"id": "S_PRODUCT", "fromUnitId": "R1", "toUnitId": "P1"}
      ]
    }
    $reactor$::jsonb
),
(
    '00000000-0000-4000-8000-000000000002',
    'Example: Separator — A/B recovery',
    TRUE,
    $separator$
    {
      "components": [
        {"id": "A", "name": "A"},
        {"id": "B", "name": "B"}
      ],
      "units": [
        {"id": "F1", "type": "FEED", "params": {"totalFlow": 100.0, "moleFractions": [0.6, 0.4]}},
        {"id": "SEP1", "type": "SEPARATOR", "params": {"componentRecoveryByOutlet": {"S_A_RICH": [0.9, 0.1], "S_B_RICH": [0.1, 0.9]}}},
        {"id": "P_A", "type": "PRODUCT", "params": {}},
        {"id": "P_B", "type": "PRODUCT", "params": {}}
      ],
      "streams": [
        {"id": "S_FEED", "fromUnitId": "F1", "toUnitId": "SEP1"},
        {"id": "S_A_RICH", "fromUnitId": "SEP1", "toUnitId": "P_A"},
        {"id": "S_B_RICH", "fromUnitId": "SEP1", "toUnitId": "P_B"}
      ]
    }
    $separator$::jsonb
),
(
    '00000000-0000-4000-8000-000000000003',
    'Example: Recycle — 90% recycle with purge',
    TRUE,
    $recycle$
    {
      "components": [
        {"id": "A", "name": "A"},
        {"id": "B", "name": "B"}
      ],
      "units": [
        {"id": "F1", "type": "FEED", "params": {"totalFlow": 100.0, "moleFractions": [0.7, 0.3]}},
        {"id": "M1", "type": "MIXER", "params": {}},
        {"id": "SP1", "type": "SPLITTER", "params": {"splitFractions": {"S_RECYCLE": 0.9, "S_PURGE": 0.1}}},
        {"id": "P1", "type": "PRODUCT", "params": {}}
      ],
      "streams": [
        {"id": "S_FRESH", "fromUnitId": "F1", "toUnitId": "M1"},
        {"id": "S_MIXED", "fromUnitId": "M1", "toUnitId": "SP1"},
        {"id": "S_RECYCLE", "fromUnitId": "SP1", "toUnitId": "M1"},
        {"id": "S_PURGE", "fromUnitId": "SP1", "toUnitId": "P1"}
      ]
    }
    $recycle$::jsonb
);
