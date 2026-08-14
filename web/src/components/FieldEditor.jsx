import { useEffect, useState } from "react";
import { updateField } from "../api/client.js";

function confidenceTier(confidence) {
  const pct = (confidence || 0) * 100;
  if (pct >= 80) return "high";
  if (pct >= 50) return "mid";
  return "low";
}

function buildRows(fields) {
  return fields.map((f) => ({
    key: f.field_key,
    original: f,
    value: f.edited_value ?? f.field_value ?? "",
    isVerified: f.is_verified,
    dirty: false,
  }));
}

function isRowDirty(row, value, isVerified) {
  const savedValue = row.original.edited_value ?? row.original.field_value ?? "";
  return value !== savedValue || isVerified !== row.original.is_verified;
}

export default function FieldEditor({ documentId, fields, onSaved }) {
  const [rows, setRows] = useState(() => buildRows(fields));
  const [saving, setSaving] = useState({});
  const [errors, setErrors] = useState({});

  useEffect(() => {
    setRows(buildRows(fields));
  }, [fields]);

  function handleValueChange(key, value) {
    setRows((prev) =>
      prev.map((r) => (r.key === key ? { ...r, value, dirty: isRowDirty(r, value, r.isVerified) } : r))
    );
  }

  function handleVerifiedToggle(key) {
    setRows((prev) =>
      prev.map((r) => {
        if (r.key !== key) return r;
        const isVerified = !r.isVerified;
        return { ...r, isVerified, dirty: isRowDirty(r, r.value, isVerified) };
      })
    );
  }

  async function saveRow(key) {
    const row = rows.find((r) => r.key === key);
    if (!row) return;

    setSaving((prev) => ({ ...prev, [key]: true }));
    setErrors((prev) => ({ ...prev, [key]: null }));
    try {
      const result = await updateField(documentId, key, {
        editedValue: row.value,
        isVerified: row.isVerified,
      });
      setRows((prev) =>
        prev.map((r) => (r.key === key ? { ...r, original: result.field, dirty: false } : r))
      );
      onSaved?.(result.field);
    } catch (err) {
      setErrors((prev) => ({ ...prev, [key]: err.message }));
    } finally {
      setSaving((prev) => ({ ...prev, [key]: false }));
    }
  }

  async function saveAll() {
    const dirtyKeys = rows.filter((r) => r.dirty).map((r) => r.key);
    for (const key of dirtyKeys) {
      // eslint-disable-next-line no-await-in-loop
      await saveRow(key);
    }
  }

  if (rows.length === 0) {
    return (
      <div className="field-editor">
        <p>No extracted fields yet.</p>
      </div>
    );
  }

  const anyDirty = rows.some((r) => r.dirty);

  return (
    <div className="field-editor">
      <div className="field-editor-header">
        <h3>Extracted fields</h3>
        <button className="btn btn-primary" onClick={saveAll} disabled={!anyDirty}>
          Save all
        </button>
      </div>
      {rows.map((row) => {
        const isUnfound = !row.value;
        return (
          <div key={row.key} className={`field-row${isUnfound ? " field-row-unfound" : ""}`}>
            <div className="field-row-label">
              <span className="field-key">{row.key}</span>
              <span className={`confidence-badge confidence-${confidenceTier(row.original.confidence)}`}>
                {Math.round((row.original.confidence || 0) * 100)}%
              </span>
            </div>
            <input
              type="text"
              className="field-row-input"
              value={row.value}
              placeholder={isUnfound ? "Not found" : ""}
              onChange={(e) => handleValueChange(row.key, e.target.value)}
            />
            <label className="field-verify-toggle">
              <input
                type="checkbox"
                checked={row.isVerified}
                onChange={() => handleVerifiedToggle(row.key)}
              />
              Verified
            </label>
            <button className="btn" onClick={() => saveRow(row.key)} disabled={!row.dirty || saving[row.key]}>
              {saving[row.key] ? "Saving…" : "Save"}
            </button>
            {errors[row.key] && <span className="form-error">{errors[row.key]}</span>}
          </div>
        );
      })}
    </div>
  );
}
