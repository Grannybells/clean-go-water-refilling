export interface CustomerType {
  id: number;
  customer_refno: string;
  type: string;
  description: string | null;
  created_by: number | null;
  created_at: string;
}

export interface Customer {
  cus_refno: number;
  cus_name: string;
  cus_address: string | null;
  cus_contactno: string | null;
  cus_email: string | null;
  cus_birthdate: string | null;
  cus_joindate: string | null;
  cus_type: string;
  cus_branch: string | null;
  cus_datecreated: string;
  cus_userid: number | null;
  cus_code: string;
  cus_type_name: string | null;
  /** Number of special water rates (customerRate rows). */
  rate_count?: number;
}

/** A water product with its standard prices and the customer's rate. */
export interface CustomerRateRow {
  wr_code: string;
  wr_desc: string;
  wr_conttype: string | null;
  wr_pup_uprice: number;
  wr_del_uprice: number | null;
  cr_refno: number | null;
  cr_pup_uprice: number | null;
  cr_del_uprice: number | null;
  cr_createdat: string | null;
  cr_createdby: string | null;
  cr_updatedat: string | null;
  cr_updateby: string | null;
}

/** null price = use the standard price; both null removes the rate. */
export interface CustomerRateInput {
  wr_code: string;
  pup_uprice: number | null;
  del_uprice: number | null;
}
