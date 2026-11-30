import React, { useState } from 'react';
import { useERP, formatRoleTitle } from '../../context/ERPContext';
import { User, Permission, Role } from '../../types';
import { ShieldCheck, Shield, Check, Lock, EditPencil, Trash, UserPlus, Key, CheckCircle, Eye, EyeClosed, Xmark } from 'iconoir-react';

const ALL_PERMISSIONS: { id: Permission; label: string; category: string }[] = [
  { id: 'view_dashboard', label: 'View Management Dashboard', category: 'General' },
  { id: 'view_sales', label: 'View Sales History', category: 'Sales' },
  { id: 'process_sales', label: 'Process Sales & Receipts', category: 'Sales' },
  { id: 'view_production', label: 'View Production Logs', category: 'Production' },
  { id: 'record_production', label: 'Record Production Batches', category: 'Production' },
  { id: 'view_inventory', label: 'View Stock Inventory Balance', category: 'Inventory' },
  { id: 'adjust_inventory', label: 'Adjust Stock Levels', category: 'Inventory' },
  { id: 'view_products', label: 'View Product Catalog', category: 'Products' },
  { id: 'manage_products', label: 'Add/Edit Products & Prices', category: 'Products' },
  { id: 'view_expenses', label: 'View Operational Expenses', category: 'Finance' },
  { id: 'record_expenses', label: 'Record & Approve Expenses', category: 'Finance' },
  { id: 'view_reports', label: 'View Operational Reports', category: 'Reports' },
  { id: 'export_reports', label: 'Export Reports (PDF/CSV)', category: 'Reports' },
  { id: 'manage_users', label: 'Manage Users & RBAC Permissions', category: 'Admin' },
  { id: 'manage_settings', label: 'Manage System Settings', category: 'Admin' },
  { id: 'view_system_logs', label: 'View System Audit Logs', category: 'Admin' },
];

export const UsersRBACView: React.FC = () => {
  const { 
    users, 
    currentUser, 
    addUser, 
    updateUserPermissions, 
    updateUserProfile,
    deleteUser,
    hasPermission,
    requestAdminAuth,
    adminResetUserPassword
  } = useERP();

  const [selectedUserForEdit, setSelectedUserForEdit] = useState<User | null>(null);
  const [selectedUserForReset, setSelectedUserForReset] = useState<User | null>(null);
  const [showAddModal, setShowAddModal] = useState<boolean>(false);

  // Reset Password State
  const [resetNewPassword, setResetNewPassword] = useState<string>('');
  const [resetConfirmPassword, setResetConfirmPassword] = useState<string>('');
  const [resetError, setResetError] = useState<string>('');
  const [resetSuccess, setResetSuccess] = useState<string>('');
  const [isResetting, setIsResetting] = useState<boolean>(false);
  const [showResetPass, setShowResetPass] = useState<boolean>(false);

  // Edit User State
  const [editName, setEditName] = useState<string>('');
  const [editUsername, setEditUsername] = useState<string>('');
  const [editPassword, setEditPassword] = useState<string>('');
  const [editRole, setEditRole] = useState<Role>('sales_cashier');
  const [editVatMode, setEditVatMode] = useState<'VAT' | 'NON_VAT' | 'ALL'>('NON_VAT');
  const [editError, setEditError] = useState<string>('');
  const [isSavingEdit, setIsSavingEdit] = useState<boolean>(false);

  // New User Form State
  const [newUserName, setNewUserName] = useState('');
  const [newUserEmail, setNewUserEmail] = useState('');
  const [newUsername, setNewUsername] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [newUserRole, setNewUserRole] = useState<Role>('sales_cashier');
  const [newUserRoleTitle, setNewUserRoleTitle] = useState('Cashier');
  const [newVatMode, setNewVatMode] = useState<'VAT' | 'NON_VAT' | 'ALL'>('NON_VAT');
  const [newUserPermissions, setNewUserPermissions] = useState<Permission[]>([
    'view_dashboard', 'view_sales', 'process_sales', 'view_customers', 'view_products', 'view_inventory', 'view_production', 'record_production', 'view_debts', 'record_customer_payment', 'manage_customer_debts', 'view_reports', 'export_reports'
  ]);

  const handleRoleChange = (role: Role) => {
    setNewUserRole(role);
    switch (role) {
      case 'admin':
        setNewUserRoleTitle('System Administrator');
        setNewUserPermissions(ALL_PERMISSIONS.map(p => p.id));
        setNewVatMode('ALL');
        break;
      case 'general_manager':
        setNewUserRoleTitle('General Operations Manager');
        setNewUserPermissions([
          'view_dashboard', 'view_sales', 'process_sales', 'view_customers', 'manage_customers',
          'view_production', 'record_production', 'view_inventory', 'adjust_inventory',
          'view_products', 'manage_products', 'view_expenses', 'record_expenses',
          'view_reports', 'export_reports', 'view_debts', 'record_customer_payment', 'manage_customer_debts'
        ]);
        setNewVatMode('ALL');
        break;
      case 'production_officer':
        setNewUserRoleTitle('Production Supervisor');
        setNewUserPermissions(['view_dashboard', 'view_production', 'record_production', 'view_inventory', 'view_products']);
        setNewVatMode('ALL');
        break;
      case 'sales_cashier':
        setNewUserRoleTitle('Cashier');
        setNewUserPermissions(['view_dashboard', 'view_sales', 'process_sales', 'view_products', 'view_inventory', 'view_production', 'record_production', 'view_reports', 'export_reports']);
        break;
      case 'inventory_manager':
        setNewUserRoleTitle('Inventory Overseer');
        setNewUserPermissions(['view_dashboard', 'view_inventory', 'adjust_inventory', 'view_products', 'manage_products', 'view_production', 'record_production']);
        setNewVatMode('ALL');
        break;
      case 'finance_manager':
        setNewUserRoleTitle('Finance & Accounts Manager');
        setNewUserPermissions(['view_dashboard', 'view_sales', 'view_customers', 'view_debts', 'record_customer_payment', 'manage_customer_debts', 'view_expenses', 'record_expenses', 'view_production', 'record_production', 'view_reports', 'export_reports']);
        setNewVatMode('ALL');
        break;
    }
  };

  const handleVatModeChange = (mode: 'VAT' | 'NON_VAT' | 'ALL') => {
    setNewVatMode(mode);
    if (newUserRole === 'sales_cashier') {
      setNewUserRoleTitle('Cashier');
    }
  };

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newUserName.trim() || !newUserEmail.trim()) {
      alert('User Name and Email are required.');
      return;
    }
    if (!newPassword || newPassword.trim().length < 6) {
      alert('A password with at least 6 characters is required.');
      return;
    }

    const uName = newUsername.trim() || newUserName.trim().toLowerCase().replace(/\s+/g, '_');
    try {
      await addUser({
        name: newUserName.trim(),
        username: uName,
        email: newUserEmail.trim(),
        role: newUserRole,
        roleTitle: newUserRoleTitle,
        code: uName.toUpperCase() || `USER_${Math.floor(100 + Math.random() * 900)}`,
        avatarUrl: `https://ui-avatars.com/api/?name=${encodeURIComponent(newUserName)}&background=091426&color=fff`,
        permissions: newUserPermissions,
        status: 'Active',
        vatMode: newVatMode
      }, newPassword.trim(), uName);

      setShowAddModal(false);
      setNewUserName('');
      setNewUserEmail('');
      setNewUsername('');
      setNewPassword('');
      alert('New user account registered successfully!');
    } catch (err: any) {
      alert(err.message || 'Failed to create user account.');
    }
  };

  const openEditModal = (u: User) => {
    setSelectedUserForEdit(u);
    setEditName(u.name);
    setEditUsername(u.username || '');
    setEditPassword('');
    const rawRole = (u.role as string) === 'sales_manager' ? 'sales_cashier' : u.role;
    setEditRole(rawRole as Role);
    setEditVatMode(u.vatMode || 'ALL');
    setEditError('');
  };

  const handleTogglePermissionEdit = (permissionId: Permission) => {
    if (!selectedUserForEdit) return;
    const current = selectedUserForEdit.permissions;
    const updated = current.includes(permissionId)
      ? current.filter(p => p !== permissionId)
      : [...current, permissionId];

    setSelectedUserForEdit({ ...selectedUserForEdit, permissions: updated });
  };

  const handleSaveUserPermissions = async () => {
    if (!selectedUserForEdit) return;
    setEditError('');

    if (!editName.trim()) {
      setEditError('User name cannot be empty.');
      return;
    }
    if (!editUsername.trim()) {
      setEditError('Username cannot be empty.');
      return;
    }
    if (editPassword.trim() && editPassword.trim().length < 6) {
      setEditError('New password must be at least 6 characters.');
      return;
    }

    setIsSavingEdit(true);
    try {
      await updateUserProfile(selectedUserForEdit.id, {
        name: editName.trim(),
        username: editUsername.trim().toLowerCase().replace(/\s+/g, '_'),
        password: editPassword.trim() || undefined,
        role: editRole,
        vatMode: editVatMode,
        permissions: selectedUserForEdit.permissions
      });
      setSelectedUserForEdit(null);
      alert('User details, security role, and permissions updated successfully!');
    } catch (err: any) {
      setEditError(err.message || 'Failed to update user.');
    } finally {
      setIsSavingEdit(false);
    }
  };

  const openResetPasswordModal = (user: User) => {
    setSelectedUserForReset(user);
    setResetNewPassword('');
    setResetConfirmPassword('');
    setResetError('');
    setResetSuccess('');
    setShowResetPass(false);
  };

  const handleGenerateRandomPassword = () => {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789!@#$';
    let pass = '';
    for (let i = 0; i < 8; i++) {
      pass += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    setResetNewPassword(pass);
    setResetConfirmPassword(pass);
    setShowResetPass(true);
  };

  const handleResetPasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedUserForReset) return;
    setResetError('');
    setResetSuccess('');

    if (resetNewPassword.length < 6) {
      setResetError('New password must be at least 6 characters long.');
      return;
    }
    if (resetNewPassword !== resetConfirmPassword) {
      setResetError('Passwords do not match.');
      return;
    }

    setIsResetting(true);
    try {
      const res = await adminResetUserPassword(selectedUserForReset.id, resetNewPassword);
      if (res.success) {
        setResetSuccess(`Password for ${selectedUserForReset.name} has been reset successfully!`);
        setTimeout(() => {
          setSelectedUserForReset(null);
          setResetSuccess('');
        }, 1600);
      } else {
        setResetError(res.message || 'Failed to reset password.');
      }
    } catch (err: any) {
      setResetError(err?.message || 'Failed to reset password.');
    } finally {
      setIsResetting(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center pb-3 border-b border-[#c5c6cd] gap-2">
        <div>
          <h2 className="text-xl font-bold text-[#091426]">Role-Based Access Control (RBAC) & Staff Security Policy</h2>
          <p className="text-xs text-[#45474c]">Configure staff credentials, security authority levels, and strict module access privileges</p>
        </div>
        {hasPermission('manage_users') && (
          <button
            onClick={() => setShowAddModal(true)}
            className="px-3.5 py-2 bg-[#091426] hover:bg-[#122442] text-white text-xs font-bold rounded flex items-center gap-1.5 transition-colors cursor-pointer"
          >
            <UserPlus className="w-4 h-4" />
            Add Staff Account
          </button>
        )}
      </div>

      {/* Users List & Role Summary */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* User Cards List */}
        <div className="lg:col-span-7 space-y-3">
          <div className="flex justify-between items-center">
            <h3 className="font-bold text-xs text-[#091426] uppercase tracking-wider">
              System Accounts & Registered Credentials ({users.length})
            </h3>
          </div>

          <div className="space-y-2.5">
            {users.map((u) => {
              const isCurrentSession = u.id === currentUser.id;

              return (
                <div
                  key={u.id}
                  className={`bg-white border p-3.5 rounded flex items-center justify-between gap-4 transition-all shadow-xs ${
                    isCurrentSession ? 'border-[#091426] ring-1 ring-[#091426]' : 'border-[#c5c6cd] hover:border-slate-400'
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <img
                      src={u.avatarUrl}
                      alt={u.name}
                      className="w-10 h-10 rounded border border-[#c5c6cd] object-cover bg-slate-100"
                    />
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-sm text-[#091426]">{u.name}</span>
                        {isCurrentSession && (
                          <span className="bg-emerald-50 border border-emerald-300 text-emerald-800 text-[10px] font-mono-data font-bold px-2 py-0.5 rounded">
                            ACTIVE SESSION
                          </span>
                        )}
                        {u.vatMode && u.vatMode !== 'ALL' && (
                          <span className={`text-[9px] font-mono-data font-bold px-1.5 py-0.5 rounded border ${
                            u.vatMode === 'VAT' 
                              ? 'bg-amber-50 text-amber-800 border-amber-300' 
                              : 'bg-teal-50 text-teal-800 border-teal-300'
                          }`}>
                            {u.vatMode === 'VAT' ? 'Terminal 1 (Standard)' : 'Terminal 2 (Direct)'}
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-[#45474c] font-mono-data">
                        {u.username ? <span className="font-semibold text-slate-700">@{u.username} • </span> : null}
                        {u.email}
                      </p>
                      <div className="flex items-center gap-2 mt-1">
                        <span className="inline-block text-[10px] bg-slate-100 border border-slate-300 text-[#091426] font-mono-data font-bold px-2 py-0.5 rounded">
                          {formatRoleTitle(u.role, u.vatMode, u.roleTitle)}
                        </span>
                        {u.code && (
                          <span className="text-[10px] text-slate-500 font-mono-data">
                            Code: {u.code}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    {hasPermission('manage_users') && (
                      <>
                        <button
                          onClick={() => openEditModal(u)}
                          className="px-2.5 py-1.5 border border-[#c5c6cd] bg-slate-50 hover:bg-slate-100 text-[#091426] rounded text-xs flex items-center gap-1.5 transition-colors cursor-pointer"
                          title="Edit Profile, Password & Permissions"
                        >
                          <EditPencil className="w-3.5 h-3.5 text-slate-600" />
                          <span>Edit</span>
                        </button>
                        <button
                          onClick={() => openResetPasswordModal(u)}
                          className="px-2.5 py-1.5 border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-900 rounded text-xs flex items-center gap-1.5 transition-colors cursor-pointer"
                          title="Reset Password for this user"
                        >
                          <Key className="w-3.5 h-3.5 text-amber-700" />
                          <span>Reset Password</span>
                        </button>
                        {!isCurrentSession && (
                          <button
                            onClick={() => {
                              requestAdminAuth({
                                title: 'Revoke and Deactivate User Account',
                                description: `User "${u.name}" (${u.roleTitle || u.role}) - ${u.email}`,
                                warning: 'This user will be revoked and immediately barred from logging in.',
                                onConfirm: () => deleteUser(u.id)
                              });
                            }}
                            className="p-1.5 border border-rose-200 bg-rose-50 text-rose-600 hover:bg-rose-100 rounded text-xs transition-colors cursor-pointer"
                            title="Delete User Account (Admin PIN Required)"
                          >
                            <Trash className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Selected User Granular Permissions Matrix */}
        <div className="lg:col-span-5 bg-white border border-[#c5c6cd] p-4 rounded space-y-3 shadow-xs">
          <div className="flex justify-between items-center border-b border-[#c5c6cd] pb-2">
            <h3 className="font-bold text-xs text-[#091426] uppercase tracking-wider flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4 text-[#091426]" />
              Active Session Permissions
            </h3>
            <span className="text-xs text-[#45474c] font-mono-data font-bold">
              {currentUser.roleTitle}
            </span>
          </div>

          <p className="text-xs text-[#45474c] leading-relaxed">
            Module access authorities granted to authenticated user <strong>{currentUser.name}</strong>:
          </p>

          <div className="space-y-1.5 max-h-[420px] overflow-y-auto pr-1">
            {ALL_PERMISSIONS.map((perm) => {
              const isUniversalProductionPermission = perm.id === 'view_production' || perm.id === 'record_production';
              const hasIt = currentUser.role === 'admin' || isUniversalProductionPermission || currentUser.permissions.includes(perm.id);

              return (
                <div
                  key={perm.id}
                  className={`p-2 rounded text-xs flex items-center justify-between border ${
                    hasIt 
                      ? 'bg-emerald-50/50 border-emerald-200 text-emerald-900' 
                      : 'bg-slate-50 border-slate-200 text-slate-400'
                  }`}
                >
                  <span className="font-medium">{perm.label}</span>
                  {hasIt ? (
                    <span className="flex items-center gap-1 text-[10px] font-mono-data font-bold text-emerald-700">
                      <Check className="w-3.5 h-3.5" /> Granted
                    </span>
                  ) : (
                    <span className="flex items-center gap-1 text-[10px] font-mono-data font-bold text-slate-400">
                      <Lock className="w-3 h-3 text-slate-400" /> Restricted
                    </span>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Edit User Permissions Modal */}
      {selectedUserForEdit && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-xs flex items-center justify-center z-50 p-4">
          <div className="bg-white border border-[#c5c6cd] rounded shadow-xl max-w-lg w-full p-5 space-y-4">
            <div className="flex justify-between items-center pb-2 border-b border-[#c5c6cd]">
              <h3 className="font-bold text-sm text-[#091426]">
                Edit Account: {selectedUserForEdit.name} ({selectedUserForEdit.roleTitle})
              </h3>
              <button 
                onClick={() => setSelectedUserForEdit(null)} 
                className="text-slate-400 hover:text-slate-700 text-base leading-none cursor-pointer"
              >
                ✕
              </button>
            </div>

            {editError && (
              <div className="p-2 bg-rose-50 border border-rose-200 text-rose-700 rounded text-xs font-semibold">
                {editError}
              </div>
            )}

            {/* Profile Credentials: Name, Username, Password */}
            <div className="p-3 bg-slate-50 border border-slate-200 rounded text-xs space-y-2.5">
              <span className="font-bold text-slate-800 uppercase tracking-wider block text-[10px]">
                Account Profile & Login Credentials
              </span>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[10px] font-bold text-slate-700 mb-0.5">Display Name *</label>
                  <input
                    type="text"
                    value={editName}
                    onChange={(e) => setEditName(e.target.value)}
                    className="w-full border border-slate-300 p-1.5 rounded font-semibold text-slate-900 bg-white"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-slate-700 mb-0.5">Username (Login ID) *</label>
                  <input
                    type="text"
                    value={editUsername}
                    onChange={(e) => setEditUsername(e.target.value.toLowerCase().replace(/\s+/g, '_'))}
                    className="w-full border border-slate-300 p-1.5 rounded font-mono font-semibold text-slate-900 bg-white"
                  />
                </div>
              </div>
              <div>
                <label className="block text-[10px] font-bold text-slate-700 mb-0.5">
                  Reset Password (Leave blank to keep unchanged)
                </label>
                <input
                  type="password"
                  value={editPassword}
                  onChange={(e) => setEditPassword(e.target.value)}
                  placeholder="Enter min 6 chars to change password"
                  className="w-full border border-slate-300 p-1.5 rounded text-slate-900 bg-white font-mono"
                />
              </div>

              <div className="grid grid-cols-2 gap-2 pt-1 border-t border-slate-200">
                <div>
                  <label className="block text-[10px] font-bold text-slate-700 mb-0.5">Assigned Security Role</label>
                  <select
                    value={editRole}
                    onChange={(e) => setEditRole(e.target.value as Role)}
                    className="w-full border border-slate-300 p-1.5 rounded font-bold text-slate-900 bg-white"
                  >
                    <option value="admin">System Administrator</option>
                    <option value="general_manager">General Operations Manager</option>
                    <option value="sales_cashier">Cashier</option>
                    <option value="production_officer">Production Supervisor</option>
                    <option value="inventory_manager">Inventory Overseer</option>
                    <option value="finance_manager">Finance & Accounts Manager</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-slate-700 mb-0.5">Terminal Assignment</label>
                  <select
                    value={editVatMode}
                    onChange={(e) => setEditVatMode(e.target.value as 'VAT' | 'NON_VAT' | 'ALL')}
                    className="w-full border border-slate-300 p-1.5 rounded font-bold text-slate-900 bg-white"
                  >
                    <option value="NON_VAT">Terminal 2 (Direct)</option>
                    <option value="VAT">Terminal 1 (Standard)</option>
                    <option value="ALL">Universal Dual Mode (All Terminals)</option>
                  </select>
                </div>
              </div>
            </div>

            <div>
              <span className="font-bold text-slate-800 uppercase tracking-wider block text-[10px] mb-1">
                Module Permissions Matrix
              </span>
              <div className="space-y-1.5 max-h-52 overflow-y-auto pr-1 text-xs">
                {ALL_PERMISSIONS.map((perm) => {
                  const isUniversalProductionPermission = perm.id === 'view_production' || perm.id === 'record_production';
                  const isChecked = isUniversalProductionPermission || selectedUserForEdit.permissions.includes(perm.id);

                  return (
                    <label
                      key={perm.id}
                      className="flex items-center justify-between p-2 rounded bg-slate-50 border border-slate-200 hover:border-slate-300 cursor-pointer"
                    >
                      <span className="font-medium text-[#091426]">{perm.label}</span>
                      <input
                        type="checkbox"
                        checked={isChecked}
                        onChange={() => handleTogglePermissionEdit(perm.id)}
                        disabled={isUniversalProductionPermission}
                        className="w-4 h-4 text-[#091426] rounded focus:ring-0 border-slate-300 cursor-pointer"
                      />
                    </label>
                  );
                })}
              </div>
            </div>

            <div className="flex gap-2 pt-2 border-t border-[#c5c6cd]">
              <button
                type="button"
                onClick={() => setSelectedUserForEdit(null)}
                className="flex-1 py-2 bg-slate-100 text-slate-700 font-bold rounded text-xs hover:bg-slate-200 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleSaveUserPermissions}
                disabled={isSavingEdit}
                className="flex-1 py-2 bg-[#091426] hover:bg-[#122442] text-white font-bold rounded text-xs cursor-pointer"
              >
                {isSavingEdit ? 'Saving Changes...' : 'Save Profile & Permissions'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Add User Modal */}
      {showAddModal && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-xs flex items-center justify-center z-50 p-4">
          <div className="bg-white border border-[#c5c6cd] rounded shadow-xl max-w-md w-full p-5 space-y-4">
            <div className="flex justify-between items-center pb-2 border-b border-[#c5c6cd]">
              <h3 className="font-bold text-sm text-[#091426]">Create Staff Account</h3>
              <button 
                onClick={() => setShowAddModal(false)} 
                className="text-slate-400 hover:text-slate-700 text-base leading-none"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleCreateUser} className="space-y-3 text-xs">
              <div>
                <label className="block font-bold text-[#091426] mb-1">Full Staff Name</label>
                <input
                  type="text"
                  required
                  value={newUserName}
                  onChange={(e) => setNewUserName(e.target.value)}
                  placeholder="e.g. Ibrahim Bello"
                  className="w-full bg-slate-50 border border-[#c5c6cd] p-2 rounded text-[#091426]"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block font-bold text-[#091426] mb-1">Official Email</label>
                  <input
                    type="email"
                    required
                    value={newUserEmail}
                    onChange={(e) => setNewUserEmail(e.target.value)}
                    placeholder="staff@ninaplast.com"
                    className="w-full bg-slate-50 border border-[#c5c6cd] p-2 rounded text-[#091426] font-mono-data"
                  />
                </div>
                <div>
                  <label className="block font-bold text-[#091426] mb-1">Username / Code</label>
                  <input
                    type="text"
                    value={newUsername}
                    onChange={(e) => setNewUsername(e.target.value)}
                    placeholder="e.g. ibrahim_pos"
                    className="w-full bg-slate-50 border border-[#c5c6cd] p-2 rounded text-[#091426] font-mono-data"
                  />
                </div>
              </div>

              <div>
                <label className="block font-bold text-[#091426] mb-1">Account Password (Required, min 6 chars)</label>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="Minimum 6 characters"
                  className="w-full bg-slate-50 border border-[#c5c6cd] p-2 rounded text-[#091426] font-mono-data"
                />
              </div>

              <div>
                <label className="block font-bold text-[#091426] mb-1">Assigned Security Role Preset</label>
                <select
                  value={newUserRole}
                  onChange={(e) => handleRoleChange(e.target.value as Role)}
                  className="w-full bg-slate-50 border border-[#c5c6cd] p-2 rounded text-[#091426] font-bold"
                >
                  <option value="admin">System Administrator</option>
                  <option value="general_manager">General Operations Manager</option>
                  <option value="sales_cashier">Cashier</option>
                  <option value="production_officer">Production Supervisor</option>
                  <option value="inventory_manager">Inventory Overseer</option>
                  <option value="finance_manager">Finance & Accounts Manager</option>
                </select>
              </div>

              {newUserRole === 'sales_cashier' && (
                <div>
                  <label className="block font-bold text-[#091426] mb-1">Terminal Assignment</label>
                  <select
                    value={newVatMode}
                    onChange={(e) => handleVatModeChange(e.target.value as 'VAT' | 'NON_VAT' | 'ALL')}
                    className="w-full bg-slate-50 border border-[#c5c6cd] p-2 rounded text-[#091426] font-bold"
                  >
                    <option value="NON_VAT">Terminal 2 (Direct)</option>
                    <option value="VAT">Terminal 1 (Standard)</option>
                    <option value="ALL">Universal Dual Mode (All Terminals Allowed)</option>
                  </select>
                </div>
              )}

              <div className="flex gap-2 pt-3 border-t border-[#c5c6cd]">
                <button
                  type="button"
                  onClick={() => setShowAddModal(false)}
                  className="flex-1 py-2 bg-slate-100 text-slate-700 font-bold rounded cursor-pointer hover:bg-slate-200"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="flex-1 py-2 bg-[#091426] hover:bg-[#122442] text-white font-bold rounded cursor-pointer"
                >
                  Create Account
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      {/* Admin Reset User Password Modal */}
      {selectedUserForReset && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4">
          <div className="bg-white border border-slate-200 rounded-lg shadow-xl max-w-md w-full overflow-hidden animate-in fade-in duration-150">
            {/* Header */}
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between bg-slate-50/70">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-md bg-amber-600 text-white flex items-center justify-center shadow-2xs">
                  <Key className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-900 leading-tight">Admin Password Reset</h3>
                  <p className="text-[11px] text-slate-500 font-mono">
                    User: {selectedUserForReset.name} (@{selectedUserForReset.username})
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedUserForReset(null)}
                className="p-1 rounded text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition-colors cursor-pointer"
              >
                <Xmark className="w-4 h-4" />
              </button>
            </div>

            {/* Form */}
            <form onSubmit={handleResetPasswordSubmit} className="p-5 space-y-4 text-xs">
              {resetError && (
                <div className="p-3 bg-rose-50 border border-rose-200 text-rose-800 rounded font-medium">
                  {resetError}
                </div>
              )}
              {resetSuccess && (
                <div className="p-3 bg-emerald-50 border border-emerald-200 text-emerald-800 rounded font-medium flex items-center gap-2">
                  <CheckCircle className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span>{resetSuccess}</span>
                </div>
              )}

              <div className="p-3 bg-slate-50 border border-slate-200 rounded text-slate-600 text-[11px] space-y-1">
                <div className="flex justify-between">
                  <span className="font-semibold text-slate-700">Account Role:</span>
                  <span className="font-mono font-bold text-slate-900">{selectedUserForReset.roleTitle || selectedUserForReset.role}</span>
                </div>
                <div className="flex justify-between">
                  <span className="font-semibold text-slate-700">Email Address:</span>
                  <span className="font-mono text-slate-900">{selectedUserForReset.email}</span>
                </div>
              </div>

              <div className="space-y-1">
                <div className="flex items-center justify-between">
                  <label className="block text-[11px] font-semibold text-slate-700">
                    New Password * (min. 6 characters)
                  </label>
                  <button
                    type="button"
                    onClick={handleGenerateRandomPassword}
                    className="text-[10px] text-indigo-600 font-bold hover:underline cursor-pointer"
                  >
                    + Auto-Generate Random
                  </button>
                </div>
                <div className="relative">
                  <input
                    type={showResetPass ? 'text' : 'password'}
                    required
                    minLength={6}
                    value={resetNewPassword}
                    onChange={(e) => setResetNewPassword(e.target.value)}
                    placeholder="Enter new password"
                    className="w-full border border-slate-300 rounded-md p-2 pr-9 font-mono text-slate-900 bg-white focus:outline-none focus:border-slate-800"
                  />
                  <button
                    type="button"
                    onClick={() => setShowResetPass(!showResetPass)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                  >
                    {showResetPass ? <EyeClosed className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <div className="space-y-1">
                <label className="block text-[11px] font-semibold text-slate-700">
                  Confirm New Password *
                </label>
                <div className="relative">
                  <input
                    type={showResetPass ? 'text' : 'password'}
                    required
                    minLength={6}
                    value={resetConfirmPassword}
                    onChange={(e) => setResetConfirmPassword(e.target.value)}
                    placeholder="Repeat new password"
                    className="w-full border border-slate-300 rounded-md p-2 pr-9 font-mono text-slate-900 bg-white focus:outline-none focus:border-slate-800"
                  />
                </div>
              </div>

              <div className="pt-3 border-t border-slate-100 flex items-center justify-end gap-2">
                <button
                  type="button"
                  disabled={isResetting}
                  onClick={() => setSelectedUserForReset(null)}
                  className="px-3 py-2 text-slate-700 hover:bg-slate-100 rounded-md font-medium transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isResetting || !resetNewPassword || !resetConfirmPassword}
                  className="px-4 py-2 bg-amber-600 hover:bg-amber-700 disabled:opacity-50 text-white rounded-md font-semibold flex items-center gap-1.5 transition-colors shadow-xs cursor-pointer"
                >
                  <Key className="w-3.5 h-3.5" />
                  <span>{isResetting ? 'Saving...' : 'Set New Password'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
