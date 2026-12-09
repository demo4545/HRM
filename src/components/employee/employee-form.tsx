"use client";

import { useEffect, useMemo, useState } from "react";
import { CheckCircle2, ExternalLink, FileText, Upload } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { PasswordInput } from "@/components/ui/password-input";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import {
  BANK_ACCOUNT_MAX_LENGTH,
  BANK_ACCOUNT_MIN_LENGTH,
  EMPLOYEE_DOCUMENT_FIELDS,
  EMPLOYEE_MAX_EXPERIENCE_YEARS,
  formToSheetRow,
  initialEmployeeForm,
  hidesEmploymentFields,
  IFSC_CODE_LENGTH,
  maxBirthDateForMinAge,
  sanitizePersonNameInput,
  splitPersonName,
  joinPersonName,
  sheetRowToForm,
  todayIsoDate,
  validateEmployeeForm,
  validateRequiredDocuments,
  type EmployeeFieldErrors,
  type EmployeeFormState,
} from "@/lib/employee";
import { toUserFacingActionError, toUserFacingFetchError } from "@/lib/api/user-facing-error";
import { readResponseJson } from "@/lib/api/read-response-json";
import { ROLES } from "@/app/consts/common";
import { useAuth } from "@/contexts/auth-provider";
import { useNotifications } from "@/contexts/notifications-provider";
import { canManageEmployees } from "@/lib/auth/roles";
import { joinSkillsValue, parseSkillsValue } from "@/app/consts/tech-skills";
import {
  ADD_NEW_POSITION_VALUE,
  DEFAULT_POSITION_OPTIONS,
  ensurePositionInOptions,
  type PositionOption,
} from "@/lib/employee/positions";
import { Select } from "../ui/select";
import {
  getDocumentDisplayName,
  getDocumentHref,
  resolveProfileImageSrc,
} from "@/lib/employee/documents";
import { type DocumentField, FileUploaderField } from "../ui/file-uploader";
import { IndianPhoneInput } from "../ui/indian-phone-input";
import { SkillsChipsInput } from "../ui/skills-chips-input";
import { DateInput } from "../ui/date-input";
import { FormSkeleton } from "../ui/form-skeleton";

function FormField({
  label,
  id,
  children,
  className,
  error,
  optional,
  required,
}: {
  label: string;
  id: string;
  children: React.ReactNode;
  className?: string;
  error?: string;
  optional?: boolean;
  required?: boolean;
}) {
  return (
    <div className={className ?? "space-y-2"}>
      <Label htmlFor={id}>
        {label}
        {required ? (
          <span className="ml-0.5 text-red-600 dark:text-red-400" aria-hidden="true">
            *
          </span>
        ) : null}
        {optional ? <span className="text-ex-muted font-normal"> (optional)</span> : null}
      </Label>
      {children}
      {error ? <p className="text-sm text-red-600 dark:text-red-400">{error}</p> : null}
    </div>
  );
}

export type EmployeeFormProps = {
  mode: "add" | "edit";
  sheetRow?: number;
  successRedirectPath?: string;
  cancelHref?: string;
  onSaved?: () => void;
  onCancel?: () => void;
  useOwnProfileEndpoint?: boolean;
};

export function EmployeeForm({
  mode,
  sheetRow,
  successRedirectPath = "/employee",
  cancelHref = "/employee",
  onSaved,
  onCancel,
  useOwnProfileEndpoint = false,
}: EmployeeFormProps) {
  const router = useRouter();
  const { user } = useAuth();
  const { pushToast } = useNotifications();
  const canManage = user ? canManageEmployees(user.role) : false;
  const canEditRole = user?.role === ROLES.HR_MANAGER || user?.role === ROLES.SUPER_ADMIN;
  const canEditLastIncrement = user?.role !== ROLES.EMPLOYEE && user?.role !== ROLES.INTERN;
  const isEdit = mode === "edit";

  const [form, setForm] = useState<EmployeeFormState>(initialEmployeeForm);
  const [sheetHeaders, setSheetHeaders] = useState<string[]>([]);
  const [skillSuggestions, setSkillSuggestions] = useState<string[]>([]);
  const [skillsLoading, setSkillsLoading] = useState(true);
  const [skillsError, setSkillsError] = useState<string | null>(null);
  const [positionOptions, setPositionOptions] =
    useState<PositionOption[]>(DEFAULT_POSITION_OPTIONS);
  const [positionsLoading, setPositionsLoading] = useState(true);
  const [newPositionLabel, setNewPositionLabel] = useState("");
  const [addingPosition, setAddingPosition] = useState(false);
  const [showAddPosition, setShowAddPosition] = useState(false);
  const [loading, setLoading] = useState(isEdit);
  const [headersLoading, setHeadersLoading] = useState(!isEdit);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [documentFiles, setDocumentFiles] = useState<Partial<Record<DocumentField, File>>>({});
  const [existingDocuments, setExistingDocuments] = useState<{
    pancard: string;
    aadharCard: string;
    marksheet: string;
  }>({ pancard: "", aadharCard: "", marksheet: "" });
  const [profileImagePreview, setProfileImagePreview] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<EmployeeFieldErrors>({});

  const profileImageSrc = resolveProfileImageSrc(form.profileImage, profileImagePreview);
  const maxBirthDate = useMemo(() => maxBirthDateForMinAge(), []);
  const todayDate = useMemo(() => todayIsoDate(), []);
  const hideEmploymentFields = hidesEmploymentFields({
    position: form.position,
    role: form.role,
  });
  const { firstName, lastName } = useMemo(() => splitPersonName(form.name), [form.name]);

  useEffect(() => {
    return () => {
      if (profileImagePreview?.startsWith("blob:")) {
        URL.revokeObjectURL(profileImagePreview);
      }
    };
  }, [profileImagePreview]);

  const updateNamePart = (part: "first" | "last", raw: string) => {
    const value = sanitizePersonNameInput(raw);
    const nextFirst = part === "first" ? value : firstName;
    const nextLast = part === "last" ? value : lastName;

    setForm((prev) => ({ ...prev, name: joinPersonName(nextFirst, nextLast) }));
    setFieldErrors((prev) => {
      if (!prev.name) return prev;
      const next = { ...prev };
      delete next.name;
      return next;
    });
  };

  const clearProfileImagePreview = () => {
    setProfileImagePreview((prev) => {
      if (prev?.startsWith("blob:")) URL.revokeObjectURL(prev);
      return null;
    });
  };

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        setError(null);
        clearProfileImagePreview();

        if (isEdit && useOwnProfileEndpoint) {
          const response = await fetch("/api/employee/me");
          const result = await readResponseJson<{
            success?: boolean;
            message?: string;
            [key: string]: unknown;
          }>(response, "fetch");
          if (cancelled) return;

          if (!result.success) {
            setError(toUserFacingFetchError(result.message || "Employee Not Found"));
            return;
          }

          const headers = (result.headers as string[]) ?? [];
          setSheetHeaders(headers);
          const loadedForm = sheetRowToForm(headers, (result.row as string[]) ?? []);
          setForm(loadedForm);
          setExistingDocuments({
            pancard: loadedForm.pancard,
            aadharCard: loadedForm.aadharCard,
            marksheet: loadedForm.marksheet,
          });
          return;
        }

        if (isEdit && sheetRow) {
          const response = await fetch(`/api/employee?row=${sheetRow}`);
          const result = await readResponseJson<{
            success?: boolean;
            message?: string;
            [key: string]: unknown;
          }>(response, "fetch");
          if (cancelled) return;

          if (!result.success) {
            setError(toUserFacingFetchError(result.message || "Employee Not Found"));
            return;
          }

          const headers = (result.headers as string[]) ?? [];
          setSheetHeaders(headers);
          const loadedForm = sheetRowToForm(headers, (result.row as string[]) ?? []);
          setForm(loadedForm);
          setExistingDocuments({
            pancard: loadedForm.pancard,
            aadharCard: loadedForm.aadharCard,
            marksheet: loadedForm.marksheet,
          });
          return;
        }

        const response = await fetch("/api/employee?headersOnly=true");
        const result = await readResponseJson<{
          success?: boolean;
          message?: string;
          [key: string]: unknown;
        }>(response, "fetch");
        if (cancelled) return;

        if (result.success) {
          const headers = (result.headers as string[]) ?? [];
          if (headers.length === 0) {
            setError("No columns found in the employee sheet.");
          } else {
            setSheetHeaders(headers);
          }
        } else {
          setError(toUserFacingFetchError(result.message || "Failed to load sheet columns"));
        }
      } catch {
        if (!cancelled) {
          setError(
            toUserFacingFetchError(
              isEdit ? "Failed to load employee" : "Failed to load sheet columns",
            ),
          );
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
          setHeadersLoading(false);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [isEdit, sheetRow, useOwnProfileEndpoint]);

  useEffect(() => {
    let cancelled = false;

    void (async () => {
      try {
        setSkillsError(null);
        setSkillsLoading(true);

        const response = await fetch("/api/employee/skills");
        const result = await readResponseJson<{
          success?: boolean;
          message?: string;
          [key: string]: unknown;
        }>(response, "fetch");

        if (cancelled) return;

        if (result.success) {
          setSkillSuggestions(Array.isArray(result.skills) ? result.skills : []);
        } else {
          setSkillsError(result.message || "Failed to Load Skill Suggestions");
          setSkillSuggestions([]);
        }
      } catch {
        if (!cancelled) {
          setSkillsError("Failed to Load Skill Suggestions");
          setSkillSuggestions([]);
        }
      } finally {
        if (!cancelled) {
          setSkillsLoading(false);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;

    void (async () => {
      try {
        setPositionsLoading(true);
        const response = await fetch("/api/employee/positions", {
          credentials: "include",
          cache: "no-store",
        });
        const result = await readResponseJson<{
          success?: boolean;
          positions?: PositionOption[];
          message?: string;
        }>(response, "fetch");

        if (cancelled) return;

        if (result.success && Array.isArray(result.positions) && result.positions.length > 0) {
          setPositionOptions(result.positions);
        } else {
          setPositionOptions(DEFAULT_POSITION_OPTIONS);
        }
      } catch {
        if (!cancelled) {
          setPositionOptions(DEFAULT_POSITION_OPTIONS);
        }
      } finally {
        if (!cancelled) {
          setPositionsLoading(false);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, []);

  const visiblePositionOptions = useMemo(
    () => ensurePositionInOptions(positionOptions, form.position),
    [positionOptions, form.position],
  );

  const addCustomPosition = async () => {
    const label = newPositionLabel.trim();
    if (!label || addingPosition) return;

    setAddingPosition(true);
    try {
      const response = await fetch("/api/employee/positions", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ label }),
      });
      const result = await readResponseJson<{
        success?: boolean;
        message?: string;
        position?: PositionOption;
        positions?: PositionOption[];
        added?: boolean;
      }>(response, "action");

      if (!result.success || !result.position) {
        throw new Error(result.message ?? "Failed to add position");
      }

      if (Array.isArray(result.positions) && result.positions.length > 0) {
        setPositionOptions(result.positions);
      } else {
        setPositionOptions((prev) => ensurePositionInOptions(prev, result.position!.value));
      }

      setForm((prev) => ({ ...prev, position: result.position!.value }));
      setFieldErrors((prev) => {
        if (!prev.position) return prev;
        const next = { ...prev };
        delete next.position;
        return next;
      });
      setNewPositionLabel("");
      setShowAddPosition(false);
      pushToast({
        title: result.added === false ? "Position Already Exists" : "Position Added",
        body:
          result.added === false
            ? `"${result.position.label}" is already in the list.`
            : `"${result.position.label}" is now available for everyone.`,
        variant: result.added === false ? "default" : "success",
      });
    } catch (err) {
      pushToast({
        title: "Could Not Add Position",
        body: toUserFacingActionError(err),
        variant: "error",
      });
    } finally {
      setAddingPosition(false);
    }
  };

  const update =
    (field: keyof EmployeeFormState) =>
    (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => {
      let value = e.target.value;
      if (field === "panNumber") {
        value = value
          .toUpperCase()
          .replace(/[^A-Z0-9]/g, "")
          .slice(0, 10);
      } else if (field === "aadharNumber") {
        value = value.replace(/\D/g, "").slice(0, 12);
      } else if (field === "bankAccountNumber") {
        value = value.replace(/\D/g, "").slice(0, BANK_ACCOUNT_MAX_LENGTH);
      } else if (field === "ifscCode") {
        value = value
          .toUpperCase()
          .replace(/[^A-Z0-9]/g, "")
          .slice(0, IFSC_CODE_LENGTH);
      } else if (field === "name" || field === "parentName") {
        value = sanitizePersonNameInput(value);
      }

      setForm((prev) => {
        const next = { ...prev, [field]: value };
        if (
          (field === "position" || field === "role") &&
          hidesEmploymentFields({
            position: field === "position" ? value : next.position,
            role: field === "role" ? value : next.role,
          })
        ) {
          next.experience = "";
          next.joiningDate = "";
          next.lastIncrementDate = "";
          next.salary = "";
          next.skills = "";
        }
        return next;
      });

      setFieldErrors((prev) => {
        const next = { ...prev };
        delete next[field];
        if (
          (field === "position" || field === "role") &&
          hidesEmploymentFields({
            position: field === "position" ? value : form.position,
            role: field === "role" ? value : form.role,
          })
        ) {
          delete next.experience;
          delete next.joiningDate;
          delete next.lastIncrementDate;
          delete next.salary;
        }
        return next;
      });
    };

  const updateField = (field: keyof EmployeeFormState, value: string) => {
    setForm((prev) => ({ ...prev, [field]: value }));
    setFieldErrors((prev) => {
      const next = { ...prev };
      let changed = false;

      if (next[field]) {
        delete next[field];
        changed = true;
      }

      // Clear the paired "must differ" error when either phone number changes.
      if (field === "contactNumber" && next.parentContact?.toLowerCase().includes("different")) {
        delete next.parentContact;
        changed = true;
      }
      if (field === "parentContact" && next.contactNumber?.toLowerCase().includes("different")) {
        delete next.contactNumber;
        changed = true;
      }

      return changed ? next : prev;
    });
  };

  const handleFile = (field: DocumentField) => (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setDocumentFiles((prev) => ({ ...prev, [field]: file }));
    setForm((prev) => ({ ...prev, [field]: file.name }));
    setFieldErrors((prev) => {
      if (!prev[field]) return prev;
      const next = { ...prev };
      delete next[field];
      return next;
    });

    if (field === "profileImage") {
      setProfileImagePreview((prev) => {
        if (prev?.startsWith("blob:")) URL.revokeObjectURL(prev);
        return file.type.startsWith("image/") ? URL.createObjectURL(file) : null;
      });
    }
  };

  const saveEmployee = async (formData: EmployeeFormState) => {
    if (!sheetHeaders.length) {
      setError("Sheet Columns are not Loaded Yet.");
      return;
    }

    setError(null);
    setSubmitting(true);

    const rowValues = formToSheetRow(formData, sheetHeaders);

    const body = new FormData();
    body.append("values", JSON.stringify([rowValues]));
    if (isEdit && sheetRow) {
      body.append("sheetRow", String(sheetRow));
    }
    for (const field of EMPLOYEE_DOCUMENT_FIELDS) {
      const file = documentFiles[field];
      if (file) body.append(field, file);
    }

    try {
      const response = await fetch("/api/employee", {
        method: isEdit ? "PUT" : "POST",
        body,
      });
      const result = await readResponseJson<{
        success?: boolean;
        message?: string;
        [key: string]: unknown;
      }>(response, "action");

      if (result.success) {
        if (result.documentWarning) {
          setError(result.message || String(result.documentWarning));
          return;
        }

        const credentials = result.credentials as
          { username?: string; initialPassword?: string } | undefined;
        if (!isEdit && credentials && (credentials.username || credentials.initialPassword)) {
          const credentialParts = [
            credentials.username ? `Username: ${credentials.username}` : null,
            credentials.initialPassword ? `Password: ${credentials.initialPassword}` : null,
          ].filter(Boolean);
          pushToast({
            title: "Employee Created",
            body: `Share these sign-in details once (stored encrypted): ${credentialParts.join(" · ")}`,
            variant: "success",
          });
        } else {
          pushToast({
            title: isEdit ? "Employee Updated" : "Employee Created",
            body:
              (typeof result.message === "string" && result.message) ||
              (isEdit ? "Employee updated successfully." : "Employee created successfully."),
            variant: "success",
          });
        }

        if (onSaved) {
          onSaved();
        } else {
          router.push(successRedirectPath);
        }
        return;
      }

      if (result.errors && typeof result.errors === "object") {
        setFieldErrors(result.errors as EmployeeFieldErrors);
        if (Object.keys(result.errors).length > 0) {
          setError(null);
          return;
        }
      }
      setError(
        toUserFacingActionError(
          result.message || (isEdit ? "Failed to Update Employee" : "Failed to Add Employee"),
        ),
      );
    } catch (error) {
      setError(toUserFacingActionError(error));
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    const errors = isEdit
      ? validateEmployeeForm(form)
      : {
          ...validateEmployeeForm(form, {
            requireBankDetails: true,
            requireCredentials: true,
            requireWorkEmail: true,
          }),
          ...validateRequiredDocuments(documentFiles),
        };
    setFieldErrors(errors);

    if (Object.keys(errors).length > 0) {
      setError(null);
      return;
    }

    await saveEmployee(form);
  };

  if (loading) {
    return <FormSkeleton label="Loading employee…" fields={8} />;
  }

  return (
    <form onSubmit={handleSubmit} noValidate>
      <div className="mb-4 flex flex-col gap-4 xl:flex-row">
        <div className="w-full max-w-3xl space-y-6 xl:w-1/2">
          <Card>
            <CardHeader>
              <CardTitle>Employee Details</CardTitle>
            </CardHeader>
            <CardContent className="grid gap-4 sm:grid-cols-2">
              <FormField
                label="First Name"
                required
                id="firstName"
                error={fieldErrors.name && !firstName.trim() ? fieldErrors.name : undefined}
              >
                <Input
                  id="firstName"
                  value={firstName}
                  onChange={(e) => updateNamePart("first", e.target.value)}
                  required
                  aria-invalid={Boolean(fieldErrors.name && !firstName.trim())}
                />
              </FormField>

              <FormField
                label="Last Name"
                required
                id="lastName"
                error={fieldErrors.name && firstName.trim() ? fieldErrors.name : undefined}
              >
                <Input
                  id="lastName"
                  value={lastName}
                  onChange={(e) => updateNamePart("last", e.target.value)}
                  required
                  aria-invalid={Boolean(fieldErrors.name && firstName.trim())}
                />
              </FormField>

              <FormField label="Role" required id="role" error={fieldErrors.role}>
                <Select
                  id="role"
                  value={form.role}
                  onChange={update("role")}
                  disabled={isEdit && !canEditRole}
                  required
                  aria-invalid={Boolean(fieldErrors.role)}
                >
                  <option value="">Select Role</option>
                  <option value={ROLES.SUPER_ADMIN}>Super Administrator</option>
                  <option value={ROLES.HR_MANAGER}>HR Manager</option>
                  <option value={ROLES.EMPLOYEE}>Employee</option>
                  <option value={ROLES.INTERN}>Intern</option>
                </Select>
              </FormField>

              <FormField
                label="Birthday date"
                required
                id="birthdayDate"
                error={fieldErrors.birthdayDate}
              >
                <DateInput
                  id="birthdayDate"
                  value={form.birthdayDate}
                  onChange={(birthdayDate) => updateField("birthdayDate", birthdayDate)}
                  maxDate={maxBirthDate}
                  required
                  aria-invalid={Boolean(fieldErrors.birthdayDate)}
                />
              </FormField>

              <div className="space-y-2 sm:col-span-2">
                <FormField label="Address" required id="address" error={fieldErrors.address}>
                  <Textarea
                    id="address"
                    value={form.address}
                    onChange={update("address")}
                    placeholder="House/flat, street, area, city, pincode"
                    rows={3}
                    required
                    aria-invalid={Boolean(fieldErrors.address)}
                  />
                </FormField>
              </div>

              <FormField label="PAN number" required id="panNumber" error={fieldErrors.panNumber}>
                <Input
                  id="panNumber"
                  value={form.panNumber}
                  onChange={update("panNumber")}
                  placeholder="AAAAA9999A"
                  autoComplete="off"
                  maxLength={10}
                  required
                  aria-invalid={Boolean(fieldErrors.panNumber)}
                />
              </FormField>

              <FormField
                label="Aadhaar number"
                required
                id="aadharNumber"
                error={fieldErrors.aadharNumber}
              >
                <Input
                  id="aadharNumber"
                  value={form.aadharNumber}
                  onChange={update("aadharNumber")}
                  placeholder="12-digit Aadhaar Number"
                  inputMode="numeric"
                  autoComplete="off"
                  maxLength={12}
                  required
                  aria-invalid={Boolean(fieldErrors.aadharNumber)}
                />
              </FormField>

              <FormField
                label="Bank Account Number"
                id="bankAccountNumber"
                error={fieldErrors.bankAccountNumber}
                required={!isEdit}
              >
                <Input
                  id="bankAccountNumber"
                  value={form.bankAccountNumber}
                  onChange={update("bankAccountNumber")}
                  placeholder={`${BANK_ACCOUNT_MIN_LENGTH}–${BANK_ACCOUNT_MAX_LENGTH} digit account number`}
                  inputMode="numeric"
                  autoComplete="off"
                  maxLength={BANK_ACCOUNT_MAX_LENGTH}
                  aria-invalid={Boolean(fieldErrors.bankAccountNumber)}
                />
              </FormField>

              <FormField
                label="IFSC code"
                id="ifscCode"
                error={fieldErrors.ifscCode}
                required={!isEdit}
              >
                <Input
                  id="ifscCode"
                  value={form.ifscCode}
                  onChange={update("ifscCode")}
                  placeholder={`${IFSC_CODE_LENGTH}-character IFSC (e.g. SBIN0001234)`}
                  autoComplete="off"
                  maxLength={IFSC_CODE_LENGTH}
                  aria-invalid={Boolean(fieldErrors.ifscCode)}
                />
              </FormField>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Documents</CardTitle>
              <p className="text-ex-muted text-sm">
                View your uploaded documents or select a replacement. Existing files remain
                unchanged until you save your changes.
              </p>
            </CardHeader>
            <CardContent className="grid gap-4 sm:grid-cols-2">
              {(
                [
                  { field: "pancard", label: "PAN Card" },
                  { field: "aadharCard", label: "Aadhaar Card" },
                  { field: "marksheet", label: "Marksheet" },
                ] as const
              ).map(({ field, label }) => {
                const selectedFile = documentFiles[field];
                const existingValue = existingDocuments[field] || (!isEdit ? form[field] : "");
                const existingName = getDocumentDisplayName(field, existingValue);
                const existingHref = getDocumentHref(existingValue);
                const selectedName = selectedFile?.name;

                return (
                  <div key={field} className="border-ex-border space-y-3 rounded-lg border p-3">
                    <div className="flex items-center justify-between gap-2">
                      <Label htmlFor={`document-${field}`}>{label}</Label>
                      {selectedFile ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-1 text-xs font-medium text-amber-800 dark:bg-amber-950 dark:text-amber-300">
                          Replacement selected
                        </span>
                      ) : existingValue ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-1 text-xs font-medium text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300">
                          <CheckCircle2 className="size-3.5" aria-hidden />
                          Uploaded
                        </span>
                      ) : (
                        <span className="text-ex-muted text-xs">Not uploaded</span>
                      )}
                    </div>

                    {selectedFile ? (
                      <div className="flex min-w-0 items-center gap-2 text-sm">
                        <FileText className="text-ex-muted size-4 shrink-0" aria-hidden />
                        <span className="truncate" title={selectedName}>
                          {selectedName}
                        </span>
                      </div>
                    ) : existingValue ? (
                      <div className="flex min-w-0 items-center gap-2 text-sm">
                        <FileText className="text-ex-muted size-4 shrink-0" aria-hidden />
                        <span className="truncate" title={existingName}>
                          {existingName || label}
                        </span>
                      </div>
                    ) : (
                      <p className="text-ex-muted text-sm">No document uploaded yet.</p>
                    )}

                    {selectedFile ? (
                      <p className="text-ex-muted text-xs">
                        Select <strong>Save Changes</strong> below to upload this replacement.
                      </p>
                    ) : null}

                    <div className="flex flex-wrap items-center gap-2">
                      {!selectedFile && existingHref ? (
                        <a
                          href={existingHref}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-ex-secondary hover:bg-ex-surface inline-flex h-8 items-center gap-1 rounded-md px-2 text-sm font-medium hover:underline"
                        >
                          <ExternalLink className="size-3.5" aria-hidden />
                          View
                        </a>
                      ) : null}
                      <Input
                        id={`document-${field}`}
                        type="file"
                        accept=".pdf,.jpg,.jpeg,.png"
                        onChange={handleFile(field)}
                        className="sr-only"
                      />
                      <Label
                        htmlFor={`document-${field}`}
                        className="border-ex-border bg-ex-bg hover:bg-ex-surface inline-flex h-8 cursor-pointer items-center gap-1 rounded-md border px-3 text-sm font-medium transition-colors"
                      >
                        <Upload className="size-3.5" aria-hidden />
                        {existingValue || selectedFile ? "Replace" : "Upload"}
                      </Label>
                    </div>
                  </div>
                );
              })}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Emergency Contact</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="mb-4 grid gap-4 sm:grid-cols-2">
                <FormField
                  label="Contact Name"
                  required
                  id="parentName"
                  error={fieldErrors.parentName}
                >
                  <Input
                    id="parentName"
                    value={form.parentName}
                    onChange={update("parentName")}
                    required
                    aria-invalid={Boolean(fieldErrors.parentName)}
                  />
                </FormField>
                <FormField
                  label="Contact Number"
                  required
                  id="parentContact"
                  error={fieldErrors.parentContact}
                >
                  <IndianPhoneInput
                    id="parentContact"
                    value={form.parentContact}
                    onChange={(value) => updateField("parentContact", value)}
                    required
                    aria-invalid={Boolean(fieldErrors.parentContact)}
                  />
                </FormField>
              </div>
              <FormField
                label="Relationship"
                required
                id="parentDetails"
                error={fieldErrors.parentDetails}
              >
                <Select
                  id="parentDetails"
                  value={
                    ["father", "mother", "spouse", "husband", "brother", "sister"].includes(
                      form.parentDetails.trim().toLowerCase(),
                    )
                      ? form.parentDetails.trim().toLowerCase()
                      : ""
                  }
                  onChange={(e) =>
                    updateField("parentDetails", e.target.value.trim().toLowerCase())
                  }
                  required
                  aria-invalid={Boolean(fieldErrors.parentDetails)}
                >
                  <option value="">Select</option>
                  <option value="father">Father</option>
                  <option value="mother">Mother</option>
                  <option value="spouse">Spouse</option>
                  <option value="husband">Husband</option>
                  <option value="brother">Brother</option>
                  <option value="sister">Sister</option>
                </Select>
              </FormField>
            </CardContent>
          </Card>

          {error ? <p className="text-sm text-red-600 dark:text-red-400">{error}</p> : null}
        </div>
        <div className="w-full max-w-3xl space-y-6 xl:w-1/2">
          <Card>
            <CardHeader>
              <CardTitle>Profile</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="mb-4 flex items-center justify-center">
                {profileImageSrc ? (
                  <Image
                    src={profileImageSrc}
                    alt="Profile"
                    width={96}
                    height={96}
                    unoptimized
                    className="border-ex-border size-24 rounded-full border object-cover"
                  />
                ) : null}
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <FormField label="Profile image" id="profileImage">
                    <FileUploaderField
                      id="profileImage"
                      fileName={form.profileImage}
                      onChange={handleFile("profileImage")}
                    />
                  </FormField>
                </div>

                <div className="space-y-2">
                  <FormField label="Position" required id="position" error={fieldErrors.position}>
                    <Select
                      id="position"
                      value={showAddPosition ? ADD_NEW_POSITION_VALUE : form.position}
                      onChange={(e) => {
                        const value = e.target.value;
                        if (value === ADD_NEW_POSITION_VALUE) {
                          setShowAddPosition(true);
                          setNewPositionLabel("");
                          return;
                        }
                        setShowAddPosition(false);
                        setNewPositionLabel("");
                        update("position")(e);
                      }}
                      required={!showAddPosition}
                      disabled={positionsLoading || submitting}
                      aria-invalid={Boolean(fieldErrors.position)}
                    >
                      <option value="">{positionsLoading ? "Loading positions…" : "Select"}</option>
                      {visiblePositionOptions.map((position) => (
                        <option key={position.value} value={position.value}>
                          {position.label}
                        </option>
                      ))}
                      {canManage ? (
                        <option value={ADD_NEW_POSITION_VALUE}>Add new position</option>
                      ) : null}
                    </Select>
                  </FormField>
                  {canManage && showAddPosition ? (
                    <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                      <Input
                        value={newPositionLabel}
                        onChange={(e) => setNewPositionLabel(e.target.value)}
                        placeholder="Enter new position name"
                        disabled={addingPosition || submitting}
                        autoFocus
                        onKeyDown={(e) => {
                          if (e.key === "Enter") {
                            e.preventDefault();
                            void addCustomPosition();
                          }
                        }}
                      />
                      <Button
                        type="button"
                        variant="outline"
                        disabled={addingPosition || submitting || !newPositionLabel.trim()}
                        onClick={() => void addCustomPosition()}
                        className="shrink-0"
                      >
                        {addingPosition ? "Adding…" : "Add Position"}
                      </Button>
                    </div>
                  ) : null}
                </div>

                <div className="space-y-2">
                  <FormField label="Email" required id="email" error={fieldErrors.email}>
                    <Input
                      id="email"
                      type="email"
                      value={form.email}
                      onChange={update("email")}
                      placeholder="Email Address"
                      required
                      aria-invalid={Boolean(fieldErrors.email)}
                    />
                  </FormField>
                </div>

                <div className="space-y-2">
                  <FormField
                    label="Work Email"
                    id="workEmail"
                    error={fieldErrors.workEmail}
                    required={!isEdit}
                  >
                    <Input
                      id="workEmail"
                      type="email"
                      value={form.workEmail}
                      onChange={update("workEmail")}
                      placeholder="firstname.lastname@exhibytesolution.com"
                      autoComplete="off"
                      aria-invalid={Boolean(fieldErrors.workEmail)}
                    />
                  </FormField>
                </div>

                <div className="space-y-2">
                  <FormField
                    label="Contact number"
                    required
                    id="contactNumber"
                    error={fieldErrors.contactNumber}
                  >
                    <IndianPhoneInput
                      id="contactNumber"
                      value={form.contactNumber}
                      onChange={(value) => updateField("contactNumber", value)}
                      placeholder="Enter Number"
                      required
                      aria-invalid={Boolean(fieldErrors.contactNumber)}
                    />
                  </FormField>
                </div>

                <div className="space-y-2">
                  <FormField
                    label="Username"
                    id="username"
                    error={fieldErrors.username}
                    required={!isEdit}
                  >
                    <Input
                      id="username"
                      value={form.username}
                      onChange={update("username")}
                      placeholder="Enter username"
                      autoComplete="off"
                      aria-invalid={Boolean(fieldErrors.username)}
                    />
                  </FormField>
                </div>

                <div className="space-y-2">
                  <FormField
                    label="Password"
                    id="password"
                    error={fieldErrors.password}
                    required={!isEdit}
                  >
                    <PasswordInput
                      id="password"
                      value={form.password}
                      onChange={update("password")}
                      placeholder={
                        isEdit ? "Leave blank to keep current password" : "Enter password"
                      }
                      autoComplete="new-password"
                      aria-invalid={Boolean(fieldErrors.password)}
                    />
                    <p className="text-ex-muted text-xs">
                      {isEdit
                        ? "If set, must be 8+ characters with uppercase, number, and special character (@, !, etc.)."
                        : "8+ characters with one uppercase letter, one number, and one special character (@, !, etc.). Stored encrypted."}
                    </p>
                  </FormField>
                </div>

                {!hideEmploymentFields ? (
                  <>
                    {canManage ? (
                      <div className="space-y-2">
                        <FormField label="Salary (monthly)" id="salary" error={fieldErrors.salary}>
                          <Input
                            id="salary"
                            type="text"
                            inputMode="decimal"
                            value={form.salary}
                            onChange={update("salary")}
                            autoComplete="off"
                            aria-invalid={Boolean(fieldErrors.salary)}
                          />
                        </FormField>
                      </div>
                    ) : null}

                    <div className="space-y-2">
                      <FormField label="Experience" id="experience" error={fieldErrors.experience}>
                        <Input
                          id="experience"
                          type="number"
                          min={0}
                          max={EMPLOYEE_MAX_EXPERIENCE_YEARS}
                          step={0.1}
                          value={form.experience}
                          onChange={update("experience")}
                          placeholder="Years of experience"
                          aria-invalid={Boolean(fieldErrors.experience)}
                        />
                      </FormField>
                    </div>

                    <div className="space-y-2">
                      <FormField
                        label="Joining Date"
                        required
                        id="joiningDate"
                        error={fieldErrors.joiningDate}
                      >
                        <DateInput
                          id="joiningDate"
                          value={form.joiningDate}
                          onChange={(joiningDate) => updateField("joiningDate", joiningDate)}
                          maxDate={todayDate}
                          required
                          aria-invalid={Boolean(fieldErrors.joiningDate)}
                        />
                      </FormField>
                    </div>

                    <div className="space-y-2">
                      <FormField
                        label="Last Increment Date"
                        id="lastIncrementDate"
                        error={fieldErrors.lastIncrementDate}
                      >
                        <DateInput
                          id="lastIncrementDate"
                          value={form.lastIncrementDate}
                          onChange={(lastIncrementDate) =>
                            updateField("lastIncrementDate", lastIncrementDate)
                          }
                          maxDate={todayDate}
                          disabled={!canEditLastIncrement}
                          aria-invalid={Boolean(fieldErrors.lastIncrementDate)}
                        />
                      </FormField>
                    </div>
                  </>
                ) : null}
              </div>
            </CardContent>
          </Card>

          {!hideEmploymentFields ? (
            <Card>
              <CardHeader>
                <CardTitle>Skills</CardTitle>
              </CardHeader>
              <CardContent>
                <FormField label="Tech Skills" id="skills">
                  <SkillsChipsInput
                    id="skills"
                    value={parseSkillsValue(form.skills)}
                    suggestions={skillSuggestions}
                    onChange={(skills) =>
                      setForm((prev) => ({ ...prev, skills: joinSkillsValue(skills) }))
                    }
                    disabled={skillsLoading}
                  />
                  <p className="text-ex-muted text-xs">
                    {skillsError
                      ? skillsError
                      : "Enter a skill and click Add to create a tag. Click any tag to select it."}
                  </p>
                </FormField>
              </CardContent>
            </Card>
          ) : null}
        </div>
      </div>

      <div className="flex flex-wrap justify-end gap-2">
        <Button type="submit" disabled={submitting || headersLoading || !sheetHeaders.length}>
          {submitting ? "Saving…" : isEdit ? "Save Changes" : "Add Employee"}
        </Button>

        {onCancel ? (
          <Button type="button" variant="ghost" disabled={submitting} onClick={onCancel}>
            Cancel
          </Button>
        ) : (
          <Link href={cancelHref}>
            <Button type="button" variant="ghost" disabled={submitting}>
              Cancel
            </Button>
          </Link>
        )}
      </div>
    </form>
  );
}
