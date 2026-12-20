import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type {
  AssignablePerson,
  DepartmentCreateInput,
  DepartmentItem,
  DepartmentUpdateInput,
  EmployeeCreateInput,
  EmployeeDetail,
  EmployeeExitInput,
  EmployeeItem,
  EmployeeUpdateInput,
  MyEmployee,
  Role,
} from "@oohrena/shared";
import { api } from "./api";

/** Priority 2: employees, departments, and the people work can be given to. */
const KEY = ["admin", "employees"] as const;

export type StaffWithoutRecord = { userId: string; fullName: string; email: string; role: Role };
export const useEmployees = (enabled = true) =>
  useQuery({
    queryKey: [...KEY, "list"],
    queryFn: () =>
      api<{ items: EmployeeItem[]; withoutRecord: StaffWithoutRecord[] }>("/admin/employees"),
    enabled,
  });
export const useEmployee = (id: string | null) =>
  useQuery({
    queryKey: [...KEY, id],
    queryFn: () => api<EmployeeDetail>(`/admin/employees/${id}`),
    enabled: !!id,
  });
export const useDepartments = (enabled = true) =>
  useQuery({
    queryKey: [...KEY, "departments"],
    queryFn: () => api<DepartmentItem[]>("/admin/departments"),
    enabled,
  });
export const useMyEmployee = () =>
  useQuery({ queryKey: ["me", "employee"], queryFn: () => api<MyEmployee>("/me/employee") });

/** Active staff a task (or a sales lead) can be given to; with a city, only people who work there. */
export const useAssignable = (o: { cityId?: string | null; for?: "task" | "crm" } = {}) =>
  useQuery({
    queryKey: ["staff", "assignable", o.cityId ?? "", o.for ?? "task"],
    queryFn: () =>
      api<AssignablePerson[]>(
        `/staff/assignable?for=${o.for ?? "task"}${o.cityId ? `&cityId=${o.cityId}` : ""}`,
      ),
    staleTime: 60_000,
  });

export type StaffArea = { areaId: string; area: string; city: string; cityId: string };
export const useStaffAreas = () =>
  useQuery({
    queryKey: ["staff", "areas"],
    queryFn: () => api<StaffArea[]>("/staff/areas"),
    staleTime: 60_000,
  });

export function useEmployeeActions() {
  const qc = useQueryClient();
  const onSuccess = () => {
    void qc.invalidateQueries({ queryKey: KEY });
    void qc.invalidateQueries({ queryKey: ["admin", "users"] });
    void qc.invalidateQueries({ queryKey: ["staff"] });
  };
  return {
    create: useMutation({
      mutationFn: (body: EmployeeCreateInput) =>
        api<{ employee: EmployeeItem; inviteSent?: boolean; devInviteLink?: string }>(
          "/admin/employees",
          { body },
        ),
      onSuccess,
    }),
    update: useMutation({
      mutationFn: ({ id, ...body }: { id: string } & EmployeeUpdateInput) =>
        api<EmployeeDetail>(`/admin/employees/${id}`, { method: "PATCH", body }),
      onSuccess,
    }),
    activate: useMutation({
      mutationFn: (id: string) =>
        api<EmployeeDetail>(`/admin/employees/${id}/activate`, { body: {} }),
      onSuccess,
    }),
    exit: useMutation({
      mutationFn: ({ id, ...body }: { id: string } & EmployeeExitInput) =>
        api<{ pending: boolean; message?: string }>(`/admin/employees/${id}/exit`, { body }),
      onSuccess,
    }),
    rejoin: useMutation({
      mutationFn: ({ id, ...body }: { id: string; joinedOn: string; reason: string }) =>
        api<EmployeeDetail>(`/admin/employees/${id}/rejoin`, { body }),
      onSuccess,
    }),
    addDepartment: useMutation({
      mutationFn: (body: DepartmentCreateInput) =>
        api<DepartmentItem>("/admin/departments", { body }),
      onSuccess,
    }),
    editDepartment: useMutation({
      mutationFn: ({ id, ...body }: { id: string } & DepartmentUpdateInput) =>
        api<DepartmentItem>(`/admin/departments/${id}`, { method: "PATCH", body }),
      onSuccess,
    }),
  };
}
