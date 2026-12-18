export interface ModuleDef {
  module_name: string;
  page: string;
  action: string;
  description: string;
}

const crud = (page: string, label: string): ModuleDef[] => [
  { module_name: `${page}.view`,   page, action: 'view',   description: `View ${label}` },
  { module_name: `${page}.create`, page, action: 'create', description: `Create ${label}` },
  { module_name: `${page}.edit`,   page, action: 'edit',   description: `Edit ${label}` },
  { module_name: `${page}.delete`, page, action: 'delete', description: `Delete ${label}` },
];

export const MODULE_CATALOG: ModuleDef[] = [
  { module_name: 'home.view', page: 'home', action: 'view', description: 'View home screen' },
  ...crud('customer', 'customers'),
  { module_name: 'customer.waterrate', page: 'customer', action: 'waterrate', description: 'Edit and modify water rate' },
  // Water-sales area — nested sub-pages
  ...crud('water.pos', 'POS transactions'),
  { module_name: 'water.pos.backdate', page: 'water.pos', action: 'backdate', description: 'Back-date POS transactions' },
  ...crud('water.sales', 'sales history'),
  ...crud('water.transaction', 'today’s transactions'),
  ...crud('water.soa', 'customer statements of account'),
  ...crud('users', 'users'),
  // Settings area — nested sub-pages
  ...crud('settings.device', 'device settings'),
  ...crud('settings.branches', 'branches'),
  ...crud('settings.groups', 'module groups'),
  ...crud('settings.modules', 'module catalog entries'),
  ...crud('settings.roles', 'user roles'),
];

const ALL_MODULE_NAMES: string[] = MODULE_CATALOG.map((m) => m.module_name);

export const DEFAULT_GROUPS: Record<string, string[]> = {
  staff_defaults: ['home.view', 'customer.view', 'inventory.view'],
  operator_defaults: [
    'home.view',
    'customer.view',
    'water.pos.view',
    'water.sales.view',
  ],
  admin_defaults: [
    'home.view',
    'customer.view',
    'water.pos.view',
    'water.sales.view',
    // Device settings
    'settings.device.view',
    'settings.device.create',
    'settings.device.edit',
    'settings.device.delete',
    // Branches
    'settings.branches.view',
    'settings.branches.create',
    'settings.branches.edit',
    'settings.branches.delete',
  ],
  owner_defaults: ALL_MODULE_NAMES,
};

export const RESERVED_GROUPS: ReadonlySet<string> = new Set(Object.keys(DEFAULT_GROUPS));

export const ROLE_TO_DEFAULT_GROUP: Record<string, string> = {
  staff: 'staff_defaults',
  operator: 'operator_defaults',
  admin: 'admin_defaults',
  owner: 'owner_defaults',
};
