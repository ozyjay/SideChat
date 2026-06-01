export function buildModelChoices(profiles = [], modelCatalog = {}) {
  return profiles.flatMap((profile) => {
    const configured = profile.model ? [{ id: profile.model, name: profile.model }] : [];
    const discovered = Array.isArray(modelCatalog[profile.id]) ? modelCatalog[profile.id] : [];
    const models = uniqueModels([...configured, ...discovered]);

    return models.map((model) => ({
      profileId: profile.id,
      model: model.id,
      label: `${profile.name} - ${model.name ?? model.id}`,
      value: stringifyModelChoiceValue({ profileId: profile.id, model: model.id })
    }));
  });
}

export function stringifyModelChoiceValue(choice) {
  return JSON.stringify({
    profileId: choice.profileId,
    model: choice.model
  });
}

export function parseModelChoiceValue(value) {
  try {
    const parsed = JSON.parse(value);
    return {
      profileId: String(parsed.profileId ?? ""),
      model: String(parsed.model ?? "")
    };
  } catch {
    return { profileId: String(value ?? ""), model: "" };
  }
}

function uniqueModels(models) {
  const seen = new Set();
  const unique = [];

  for (const model of models) {
    const id = String(model?.id ?? "").trim();
    if (!id || seen.has(id)) continue;
    seen.add(id);
    unique.push({
      id,
      name: String(model?.name ?? id)
    });
  }

  return unique;
}
