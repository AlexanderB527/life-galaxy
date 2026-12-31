---
name: life-galaxy-dot-goals
description: Prepare a local Life Galaxy goal batch for DOT when asked to add, structure, or draft goals.
---

Read the user’s goal request. Use the exact name of a sphere visible in the selected Life Galaxy profile. Keep unconfirmed deadlines absent and steps incomplete.

Create a UTF-8 JSON file in a local location accessible to the owner. Use this format:

```json
{
  "format": "life-galaxy-dot-goals",
  "version": 1,
  "goals": [
    {
      "sphere": "Личностный рост",
      "title": "Подготовить учебный проект",
      "description": "Собрать и проверить итоговый проект.",
      "horizon": "quarter",
      "stages": ["Определить требования", "Собрать первый вариант"]
    }
  ]
}
```

Required fields are sphere and title. Optional fields are description, horizon (global, year, quarter, month, week, day), targetDate (local YYYY-MM-DD or null), and stages (up to 20 text labels). A batch contains 1–50 new goals. The application skips matching titles within the same sphere.

On the connected local computer, open the owner’s existing Life Galaxy profile and use Settings → «Черновики целей DOT». Load the file and verify the preview. Save only with the owner’s authorization. If the live profile is unavailable, give the owner the local file path for review. Keep full backups, notes, and unrelated profile data out of the workflow.
