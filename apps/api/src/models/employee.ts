import mongoose, { Schema, type InferSchemaType } from "mongoose";
import { EMPLOYMENT_STATUSES } from "@oohrena/shared";

/** Priority 2, Employee Master. Departments hold their own designations. Retired, never deleted. */
const departmentSchema = new Schema(
  {
    _id: { type: String, required: true }, // DPT-000001
    name: { type: String, required: true },
    nameKey: { type: String, required: true, unique: true },
    designations: { type: [String], default: [] },
    headId: { type: String, default: null }, // USR-
    active: { type: Boolean, default: true },
    createdBy: { type: String, required: true },
  },
  { timestamps: true, versionKey: false },
);
export const Department = mongoose.model("Department", departmentSchema, "departments");

const changeSchema = new Schema({ at: { type: Date, required: true }, by: { type: String, required: true }, what: { type: String, required: true }, reason: { type: String, default: null } }, { _id: false });

/** One record per staff login. Name, email, role and cities are read from the login, never copied here. */
const employeeSchema = new Schema(
  {
    _id: { type: String, required: true }, // EMP-000001
    userId: { type: String, required: true, unique: true, immutable: true },
    departmentId: { type: String, required: true, index: true },
    designation: { type: String, required: true },
    /** Reporting manager's login (USR-). */
    managerId: { type: String, default: null, index: true },
    /** Areas this person looks after (location master, LOC-). */
    areaIds: { type: [String], default: [] },
    joinedOn: { type: String, required: true }, // YYYY-MM-DD
    status: { type: String, enum: EMPLOYMENT_STATUSES, default: "onboarding", index: true },
    exit: {
      type: new Schema({ lastDay: String, reason: String, handoverTo: { type: String, default: null }, by: String, at: Date }, { _id: false }),
      default: null,
    },
    history: { type: [changeSchema], default: [] },
    createdBy: { type: String, required: true },
  },
  { timestamps: true, versionKey: false },
);
export const Employee = mongoose.model("Employee", employeeSchema, "employees");
export type EmployeeDoc = InferSchemaType<typeof employeeSchema> & { _id: string };
