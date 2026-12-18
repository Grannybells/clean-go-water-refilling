import { api } from "./api";
import type {
  Customer,
  CustomerRateInput,
  CustomerRateRow,
  CustomerType,
} from "@/types/customer";

export interface CreateCustomerInput {
  cus_name: string;
  cus_address?: string | null;
  cus_contactno?: string | null;
  cus_email?: string | null;
  cus_birthdate?: string | null;
  cus_type: string;
  cus_branch?: string | null;
}

export type UpdateCustomerInput = Partial<CreateCustomerInput> & {
  cus_joindate?: string | null;
};

export async function listCustomerTypes(): Promise<CustomerType[]> {
  const { types } = await api.get<{ types: CustomerType[] }>(
    "/api/customers/type",
  );
  return types;
}

export async function listCustomers(options?: {
  allBranches?: boolean;
}): Promise<Customer[]> {
  const path = options?.allBranches
    ? "/api/customers?all=1"
    : "/api/customers";
  const { customers } = await api.get<{ customers: Customer[] }>(path);
  return customers;
}

export async function createCustomer(
  input: CreateCustomerInput,
): Promise<Customer> {
  const { customer } = await api.post<{ customer: Customer }>(
    "/api/customers",
    input,
  );
  return customer;
}

export async function updateCustomer(
  cusRefno: number,
  input: UpdateCustomerInput,
): Promise<Customer> {
  const { customer } = await api.patch<{ customer: Customer }>(
    `/api/customers/${cusRefno}`,
    input,
  );
  return customer;
}

export async function getCustomerRates(
  cuscode: string,
): Promise<CustomerRateRow[]> {
  const { rates } = await api.get<{ rates: CustomerRateRow[] }>(
    `/api/customers/${encodeURIComponent(cuscode)}/rates`,
  );
  return rates;
}

/** Save changed rates; returns the customer's full, updated rate list. */
export async function saveCustomerRates(
  cuscode: string,
  rates: CustomerRateInput[],
): Promise<CustomerRateRow[]> {
  const { rates: saved } = await api.patch<{ rates: CustomerRateRow[] }>(
    `/api/customers/${encodeURIComponent(cuscode)}/rates`,
    { rates },
  );
  return saved;
}
