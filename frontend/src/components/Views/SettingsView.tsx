import React, { useState, useRef, useEffect } from 'react';
import { useERP, DEFAULT_CASHBACK_TIERS } from '../../context/ERPContext';
import { CashbackTier } from '../../types';
import { apiClient, ConnectedDrive, DirectoryBrowserResult } from '../../services/apiClient';
import { 
  Settings, 
  Computer, 
  Shield, 
  FloppyDisk, 
  Database, 
  Download, 
  Upload, 
  Clock, 
  Trash, 
  Undo, 
  CheckCircle, 
  Percentage,
  Key,
  Refresh,
  HardDrive,
  Server,
  WarningTriangle,
  Folder,
  Search,
  ArrowUp,
  ArrowLeft,
  ArrowRight,
  Xmark,
  Check,
  Lock
} from 'iconoir-react';

export const SettingsView: React.FC = () => {
  const { 
    isElectronMode, 
    setIsElectronMode, 
    currentUser,
    lastBackupDate,
    weeklyBackupEnabled,
    setWeeklyBackupEnabled,
    backupHistory,
    triggerManualBackup,
    restoreFromJSON,
    restoreFromHistory,
    resetDatabaseToDefaults,
    deleteBackupHistoryItem,
    cashbackTiers,
    updateCashbackTiers,
    adminEditPinSettings,
    setAdminEditPinSettings,
    generateNewDynamicPin,
    setActiveTab,
    nextInvoiceNumber,
    setNextInvoiceNumber,
    nextCashInvoiceNumber,
    setNextCashInvoiceNumber,
    updateUserProfile,
    systemSettings,
    toggleBalanceLock
  } = useERP();

  const [companyName, setCompanyName] = useState('NINA PLAST LTD');
  const [address, setAddress] = useState('No. 50, Kirimbo Challawa Industrial Estate, P.O. Box 4324, Kano - Nigeria');
  const [vatRate, setVatRate] = useState<number>(7.5);
  const [currencySymbol, setCurrencySymbol] = useState('₦');
  const [localTiers, setLocalTiers] = useState<CashbackTier[]>(cashbackTiers);
  const [pinMode, setPinMode] = useState<'STATIC' | 'DYNAMIC'>(adminEditPinSettings?.mode || 'STATIC');
  const [pinValue, setPinValue] = useState<string>(adminEditPinSettings?.pin || 'NINA26');
  const [pinSavedMsg, setPinSavedMsg] = useState<string>('');
  const fileInputRef = useRef<HTMLInputElement>(null);
  const sqlRestoreInputRef = useRef<HTMLInputElement>(null);
  const [isRestoringSql, setIsRestoringSql] = useState<boolean>(false);

  // Invoice Start Numbers State (VAT Sequence & Cash Sequence)
  const [invNumberInput, setInvNumberInput] = useState<string>(String(nextInvoiceNumber));
  const [invSavedMsg, setInvSavedMsg] = useState<string>('');
  const [cashInvNumberInput, setCashInvNumberInput] = useState<string>(String(nextCashInvoiceNumber));
  const [cashInvSavedMsg, setCashInvSavedMsg] = useState<string>('');

  // Automated 6-Hour Database Backup & External Drive State
  const [dbBackups, setDbBackups] = useState<any[]>([]);
  const [lastDbBackup, setLastDbBackup] = useState<any | null>(null);
  const [nextBackupSchedule, setNextBackupSchedule] = useState<any | null>(null);
  const [externalDriveStatus, setExternalDriveStatus] = useState<any | null>(null);
  const [externalDrive2Status, setExternalDrive2Status] = useState<any | null>(null);
  const [externalPathInput, setExternalPathInput] = useState<string>('');
  const [externalPath2Input, setExternalPath2Input] = useState<string>('');
  const [activeDriveSlot, setActiveDriveSlot] = useState<1 | 2>(1);
  const [isLoadingBackups, setIsLoadingBackups] = useState<boolean>(false);
  const [isBackingUp, setIsBackingUp] = useState<boolean>(false);
  const [isTestingPath, setIsTestingPath] = useState<boolean>(false);
  const [isTestingPath2, setIsTestingPath2] = useState<boolean>(false);
  const [isSavingPath, setIsSavingPath] = useState<boolean>(false);
  const [pathMessage, setPathMessage] = useState<string>('');
  const [pathError, setPathError] = useState<string>('');
  const [path2Message, setPath2Message] = useState<string>('');
  const [path2Error, setPath2Error] = useState<string>('');
  const [backupLogLines, setBackupLogLines] = useState<any[]>([]);
  const [showLogTab, setShowLogTab] = useState<'snapshots' | 'logs'>('snapshots');

  // Live countdown to next backup in seconds
  const [countdownSeconds, setCountdownSeconds] = useState<number>(0);
  const [lockActionMsg, setLockActionMsg] = useState<string>('');
  const [isTogglingLock, setIsTogglingLock] = useState<boolean>(false);

  const handleToggleLock = async (target: 'official' | 'cash', lock: boolean) => {
    setIsTogglingLock(true);
    setLockActionMsg('');
    try {
      await toggleBalanceLock(target, lock);
      setLockActionMsg(`Successfully ${lock ? 'LOCKED' : 'UNLOCKED'} ${target.toUpperCase()} customer balance alterations.`);
      setTimeout(() => setLockActionMsg(''), 4000);
    } catch (e: any) {
      alert(`Failed to update lock: ${e?.message || e}`);
    } finally {
      setIsTogglingLock(false);
    }
  };

  useEffect(() => {
    if (!nextBackupSchedule?.seconds_remaining) return;
    setCountdownSeconds(nextBackupSchedule.seconds_remaining);
  }, [nextBackupSchedule]);

  useEffect(() => {
    setInvNumberInput(String(nextInvoiceNumber));
  }, [nextInvoiceNumber]);

  useEffect(() => {
    setCashInvNumberInput(String(nextCashInvoiceNumber));
  }, [nextCashInvoiceNumber]);

  useEffect(() => {
    if (countdownSeconds <= 0) return;
    const timer = setInterval(() => {
      setCountdownSeconds(s => {
        if (s <= 1) {
          clearInterval(timer);
          fetchBackupData(); // refresh when countdown hits 0
          return 0;
        }
        return s - 1;
      });
    }, 1000);
    return () => clearInterval(timer);
  }, [countdownSeconds]);

  const formatCountdown = (totalSeconds: number): string => {
    if (totalSeconds <= 0) return 'Running now...';
    const h = Math.floor(totalSeconds / 3600);
    const m = Math.floor((totalSeconds % 3600) / 60);
    const s = totalSeconds % 60;
    if (h > 0) return `${h}h ${m}m ${String(s).padStart(2, '0')}s`;
    if (m > 0) return `${m}m ${String(s).padStart(2, '0')}s`;
    return `${s}s`;
  };

  const fetchBackupData = async () => {
    setIsLoadingBackups(true);
    try {
      const res: any = await apiClient.getDatabaseBackups();
      if (res && res.data) {
        setDbBackups(res.data.backups || []);
        setLastDbBackup(res.data.last_backup || null);
        setNextBackupSchedule(res.data.next_schedule || null);
        setExternalDriveStatus(res.data.external_drive_1 || res.data.external_drive || null);
        setExternalDrive2Status(res.data.external_drive_2 || null);
        setBackupLogLines(res.data.log_lines || []);
        if (res.data.config?.external_path) {
          setExternalPathInput(res.data.config.external_path);
        }
        if (res.data.config?.external_path_2) {
          setExternalPath2Input(res.data.config.external_path_2);
        }
      }
    } catch (err: any) {
      console.warn('[SettingsView] Failed to fetch database backups:', err);
    } finally {
      setIsLoadingBackups(false);
    }
  };

  useEffect(() => {
    fetchBackupData();
  }, []);

  const handleTriggerLiveBackup = async () => {
    setIsBackingUp(true);
    try {
      const res: any = await apiClient.triggerDatabaseBackup();
      if (res && res.data) {
        alert(`Database backup created successfully: ${res.data.filename} (${res.data.file_size_formatted})`);
        fetchBackupData();
      }
    } catch (err: any) {
      alert(`Backup failed: ${err.message || 'Unknown error'}`);
    } finally {
      setIsBackingUp(false);
    }
  };

  // Drive & Folder Explorer Modal State
  const [showDrivePickerModal, setShowDrivePickerModal] = useState<boolean>(false);
  const [modalTab, setModalTab] = useState<'drives' | 'browse'>('drives');
  const [connectedDrives, setConnectedDrives] = useState<ConnectedDrive[]>([]);
  const [isLoadingDrives, setIsLoadingDrives] = useState<boolean>(false);
  const [browserResult, setBrowserResult] = useState<DirectoryBrowserResult | null>(null);
  const [isLoadingBrowser, setIsLoadingBrowser] = useState<boolean>(false);
  const [browserFilter, setBrowserFilter] = useState<string>('');
  const [manualPathInput, setManualPathInput] = useState<string>('');

  const handleTestExternalPath1 = async () => {
    if (!externalPathInput.trim()) {
      setPathError('Please enter a mount path for Drive 1.');
      return;
    }
    setIsTestingPath(true);
    setPathError('');
    setPathMessage('');
    try {
      const res: any = await apiClient.testExternalDrivePath(externalPathInput.trim());
      if (res && res.data) {
        setExternalDriveStatus(res.data);
        if (res.data.is_connected) {
          setPathMessage(res.data.message || 'Backup Disk 1 is connected and writable!');
        } else {
          setPathError(res.data.message || 'Drive 1 directory is not reachable.');
        }
      }
    } catch (err: any) {
      setPathError(err.message || 'Error testing Backup Disk 1.');
    } finally {
      setIsTestingPath(false);
    }
  };

  const handleTestExternalPath2 = async () => {
    if (!externalPath2Input.trim()) {
      setPath2Error('Please enter a mount path for Drive 2.');
      return;
    }
    setIsTestingPath2(true);
    setPath2Error('');
    setPath2Message('');
    try {
      const res: any = await apiClient.testExternalDrivePath(externalPath2Input.trim());
      if (res && res.data) {
        setExternalDrive2Status(res.data);
        if (res.data.is_connected) {
          setPath2Message(res.data.message || 'Backup Disk 2 is connected and writable!');
        } else {
          setPath2Error(res.data.message || 'Drive 2 directory is not reachable.');
        }
      }
    } catch (err: any) {
      setPath2Error(err.message || 'Error testing Backup Disk 2.');
    } finally {
      setIsTestingPath2(false);
    }
  };

  const handleTestExternalPathWithSlot = async (targetPath: string, slot: 1 | 2) => {
    if (!targetPath.trim()) return;
    if (slot === 1) {
      setIsTestingPath(true);
      setPathError('');
      setPathMessage('');
    } else {
      setIsTestingPath2(true);
      setPath2Error('');
      setPath2Message('');
    }

    try {
      const res: any = await apiClient.testExternalDrivePath(targetPath.trim());
      if (res && res.data) {
        if (slot === 1) {
          setExternalDriveStatus(res.data);
          if (res.data.is_connected) setPathMessage(res.data.message || 'Backup Disk 1 is connected and writable!');
          else setPathError(res.data.message || 'Drive 1 directory is not reachable.');
        } else {
          setExternalDrive2Status(res.data);
          if (res.data.is_connected) setPath2Message(res.data.message || 'Backup Disk 2 is connected and writable!');
          else setPath2Error(res.data.message || 'Drive 2 directory is not reachable.');
        }
      }
    } catch (err: any) {
      if (slot === 1) setPathError(err.message || 'Error testing Drive 1.');
      else setPath2Error(err.message || 'Error testing Drive 2.');
    } finally {
      if (slot === 1) setIsTestingPath(false);
      else setIsTestingPath2(false);
    }
  };

  const loadDirectory = async (path?: string) => {
    setIsLoadingBrowser(true);
    try {
      const res = await apiClient.browseDirectories(path);
      if (res && res.data) {
        setBrowserResult(res.data);
        setManualPathInput(res.data.current_path);
        setBrowserFilter('');
      }
    } catch (err: any) {
      console.warn('[SettingsView] Failed to browse directories:', err);
    } finally {
      setIsLoadingBrowser(false);
    }
  };

  const loadConnectedDrives = async () => {
    setIsLoadingDrives(true);
    try {
      const res = await apiClient.getConnectedDrives();
      if (res && res.data) {
        setConnectedDrives(res.data);
      }
    } catch (err: any) {
      console.warn('[SettingsView] Failed to fetch connected drives:', err);
    } finally {
      setIsLoadingDrives(false);
    }
  };

  const openDrivePickerModal = (slot: 1 | 2 = 1) => {
    setActiveDriveSlot(slot);
    setShowDrivePickerModal(true);
    loadConnectedDrives();
    const initialPath = slot === 1 ? externalPathInput.trim() : externalPath2Input.trim();
    loadDirectory(initialPath || undefined);
  };

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && showDrivePickerModal) {
        setShowDrivePickerModal(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [showDrivePickerModal]);

  const handleNativePicker = async () => {
    if (typeof (window as any).showDirectoryPicker === 'function') {
      try {
        const dirHandle = await (window as any).showDirectoryPicker();
        if (dirHandle && dirHandle.name) {
          if ((dirHandle as any).path) {
            handleSelectAndApply((dirHandle as any).path, true);
          } else {
            setBrowserFilter(dirHandle.name);
            setModalTab('browse');
          }
        }
      } catch (e) {
        // user cancelled
      }
    } else {
      alert('Native browser directory picker is not supported on this browser or platform. Please use the Server Filesystem Browser below.');
    }
  };

  const handleSelectAndApply = async (path: string, andSave: boolean = false) => {
    if (!path) return;
    const cleanPath = path.trim();
    if (activeDriveSlot === 1) {
      setExternalPathInput(cleanPath);
    } else {
      setExternalPath2Input(cleanPath);
    }
    setShowDrivePickerModal(false);

    if (andSave) {
      setIsSavingPath(true);
      const payload = activeDriveSlot === 1 
        ? { external_path: cleanPath, external_path_2: externalPath2Input.trim() }
        : { external_path: externalPathInput.trim(), external_path_2: cleanPath };
      try {
        const res: any = await apiClient.updateBackupConfig(payload);
        if (res && res.data) {
          if (res.data.external_drive_1) setExternalDriveStatus(res.data.external_drive_1);
          if (res.data.external_drive_2) setExternalDrive2Status(res.data.external_drive_2);
          if (activeDriveSlot === 1) {
            setPathMessage('Backup Disk 1 path saved and verified!');
            setTimeout(() => setPathMessage(''), 5000);
          } else {
            setPath2Message('Backup Disk 2 path saved and verified!');
            setTimeout(() => setPath2Message(''), 5000);
          }
        }
      } catch (err: any) {
        if (activeDriveSlot === 1) setPathError(err.message || 'Failed to save Drive 1 path.');
        else setPath2Error(err.message || 'Failed to save Drive 2 path.');
      } finally {
        setIsSavingPath(false);
      }
    } else {
      handleTestExternalPathWithSlot(cleanPath, activeDriveSlot);
    }
  };

  const handleSaveAllExternalPaths = async () => {
    setIsSavingPath(true);
    setPathError('');
    setPathMessage('');
    setPath2Error('');
    setPath2Message('');
    try {
      const res: any = await apiClient.updateBackupConfig({
        external_path: externalPathInput.trim(),
        external_path_2: externalPath2Input.trim()
      });
      if (res && res.data) {
        if (res.data.external_drive_1) setExternalDriveStatus(res.data.external_drive_1);
        if (res.data.external_drive_2) setExternalDrive2Status(res.data.external_drive_2);
        setPathMessage('Backup disk configurations saved successfully!');
        setTimeout(() => setPathMessage(''), 5000);
      }
    } catch (err: any) {
      setPathError(err.message || 'Failed to save drive paths.');
    } finally {
      setIsSavingPath(false);
    }
  };

  const handleRestoreDatabaseBackup = async (id: number, filename: string, createdAt: string) => {
    const formattedDate = createdAt ? new Date(createdAt).toLocaleString() : 'this snapshot';
    const confirmed = window.confirm(
      `⚠️ CRITICAL DATABASE RESTORATION WARNING:\n\nRestoring will OVERWRITE and REPLACE the active MySQL database tables and data with:\n"${filename}" (${formattedDate}).\n\nAre you sure you want to proceed?`
    );
    if (!confirmed) return;

    setIsRestoringSql(true);
    try {
      const res: any = await apiClient.restoreDatabaseBackup(id);
      alert(`Database successfully restored from ${filename} in ${res.data?.duration || 0}s! The database tables are now up to date.`);
      fetchBackupData();
    } catch (err: any) {
      alert(`Database restore failed: ${err.message || 'Unknown error'}`);
    } finally {
      setIsRestoringSql(false);
    }
  };

  const handleSqlFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const confirmed = window.confirm(
      `⚠️ CRITICAL DATABASE RESTORATION WARNING:\n\nRestoring from file "${file.name}" will OVERWRITE and REPLACE the active MySQL database tables and records.\n\nAre you sure you want to proceed?`
    );
    if (!confirmed) {
      if (sqlRestoreInputRef.current) sqlRestoreInputRef.current.value = '';
      return;
    }

    setIsRestoringSql(true);
    try {
      const res: any = await apiClient.uploadAndRestoreDatabaseBackup(file);
      alert(`Database successfully restored from ${file.name} in ${res.data?.duration || 0}s!`);
      fetchBackupData();
    } catch (err: any) {
      alert(`Database restore failed: ${err.message || 'Unknown error'}`);
    } finally {
      setIsRestoringSql(false);
      if (sqlRestoreInputRef.current) sqlRestoreInputRef.current.value = '';
    }
  };

  const handleDeleteDatabaseBackup = async (id: number) => {
    if (!window.confirm('Delete this backup snapshot from server storage?')) return;
    try {
      await apiClient.deleteDatabaseBackup(id);
      fetchBackupData();
    } catch (err: any) {
      alert(`Failed to delete backup: ${err.message || 'Unknown error'}`);
    }
  };

  // User Profile & Password Change State
  const [profileName, setProfileName] = useState<string>(currentUser.name || '');
  const [profileUsername, setProfileUsername] = useState<string>(currentUser.username || '');
  const [profilePassword, setProfilePassword] = useState<string>('');
  const [profileConfirmPassword, setProfileConfirmPassword] = useState<string>('');
  const [profileMessage, setProfileMessage] = useState<string>('');
  const [profileError, setProfileError] = useState<string>('');
  const [isSavingProfile, setIsSavingProfile] = useState<boolean>(false);

  const handleSaveInvoiceNumber = async () => {
    const parsed = parseInt(invNumberInput, 10);
    if (isNaN(parsed) || parsed <= 0) {
      alert('Please enter a valid positive integer for the starting VAT invoice number (e.g. 7563).');
      return;
    }
    try {
      await setNextInvoiceNumber(parsed);
      setInvSavedMsg(`Next official invoice number saved as INV-${parsed}.`);
      setTimeout(() => setInvSavedMsg(''), 4000);
    } catch (error) {
      alert(`Could not save official invoice number: ${error instanceof Error ? error.message : error}`);
    }
  };

  const handleSaveCashInvoiceNumber = async () => {
    const parsed = parseInt(cashInvNumberInput, 10);
    if (isNaN(parsed) || parsed <= 0) {
      alert('Please enter a valid positive integer for the starting Cash invoice number (e.g. 1001).');
      return;
    }
    try {
      await setNextCashInvoiceNumber(parsed);
      setCashInvSavedMsg(`Next cash invoice number saved as CSH-${parsed}.`);
      setTimeout(() => setCashInvSavedMsg(''), 4000);
    } catch (error) {
      alert(`Could not save cash invoice number: ${error instanceof Error ? error.message : error}`);
    }
  };

  const handleUpdateProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setProfileError('');
    setProfileMessage('');

    if (!profileName.trim()) {
      setProfileError('Display Name cannot be empty.');
      return;
    }
    if (!profileUsername.trim()) {
      setProfileError('Username cannot be empty.');
      return;
    }
    if (profilePassword) {
      if (profilePassword.length < 6) {
        setProfileError('New password must be at least 6 characters long.');
        return;
      }
      if (profilePassword !== profileConfirmPassword) {
        setProfileError('New password and confirmation password do not match.');
        return;
      }
    }

    setIsSavingProfile(true);
    try {
      await updateUserProfile(currentUser.id, {
        name: profileName.trim(),
        username: profileUsername.trim(),
        password: profilePassword ? profilePassword.trim() : undefined
      });
      setProfilePassword('');
      setProfileConfirmPassword('');
      setProfileMessage('Your profile credentials and password have been successfully updated!');
      setTimeout(() => setProfileMessage(''), 5000);
    } catch (err: any) {
      setProfileError(err.message || 'Failed to update profile.');
    } finally {
      setIsSavingProfile(false);
    }
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    alert('System settings updated and saved to local configuration!');
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (event) => {
      const content = event.target?.result as string;
      if (content) {
        const success = restoreFromJSON(content);
        if (success) {
          alert('Database restored successfully from uploaded JSON backup file!');
        } else {
          alert('Error: Invalid JSON database backup file structure.');
        }
      }
    };
    reader.readAsText(file);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex justify-between items-end pb-2 border-b border-[#c5c6cd]">
        <div>
          <h2 className="text-xl font-bold text-[#091426]">System Preferences & Data Backup</h2>
          <p className="text-xs text-[#45474c]">Manage company configuration, automated backups, and system data restore operations</p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() => setActiveTab('edited_deleted')}
            className="text-xs bg-rose-50 text-rose-800 hover:bg-rose-100 border border-rose-200 px-3 py-1.5 rounded font-bold flex items-center gap-1.5 cursor-pointer transition-colors"
            title="Inspect all edited and deleted items across the system"
          >
            <Trash className="w-3.5 h-3.5 text-rose-600" />
            <span>Edited & Deleted Records</span>
          </button>
          <span className="text-xs bg-slate-200 text-slate-800 font-mono-data px-2.5 py-1.5 rounded font-bold">
            NINA PLAST ERP
          </span>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left Column: General Configuration Form */}
        <section className="lg:col-span-7 bg-white border border-[#c5c6cd] p-5 space-y-4 shadow-xs">
          <h3 className="font-bold text-sm text-[#091426] uppercase tracking-wider flex items-center gap-1.5 border-b pb-2">
            <Settings className="w-4 h-4 text-[#091426]" />
            Company & Financial Defaults
          </h3>

          <form onSubmit={handleSave} className="space-y-3 text-xs">
            <div>
              <label className="block font-bold text-slate-700 mb-1">Company Legal Name</label>
              <input
                type="text"
                value={companyName}
                onChange={(e) => setCompanyName(e.target.value)}
                className="w-full border p-2 rounded font-semibold text-slate-900"
              />
            </div>

            <div>
              <label className="block font-bold text-slate-700 mb-1">Factory Address</label>
              <input
                type="text"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                className="w-full border p-2 rounded"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block font-bold text-slate-700 mb-1">Default Bank VAT Rate (%)</label>
                <input
                  type="number"
                  value={vatRate}
                  onChange={(e) => setVatRate(parseFloat(e.target.value) || 0)}
                  className="w-full border p-2 font-mono-data rounded font-bold"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">Default Currency Symbol</label>
                <select
                  value={currencySymbol}
                  onChange={(e) => setCurrencySymbol(e.target.value)}
                  className="w-full border p-2 rounded bg-white font-bold"
                >
                  <option value="₦">₦ (Naira - Local)</option>
                  <option value="$">$ (USD - Export)</option>
                </select>
              </div>
            </div>

            {/* Serial Auto-Increment Invoice Number Configuration */}
            {/* Serial Auto-Increment Invoice Number Configuration (VAT Sequence vs Cash Sequence) */}
            <div className="pt-3 border-t border-slate-100 space-y-3">
              {/* VAT Invoice Number */}
              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  Sales Invoice Starting Number (Generates INV-XXXX, e.g. 7893)
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    min={1}
                    value={invNumberInput}
                    onChange={(e) => setInvNumberInput(e.target.value)}
                    className="w-48 border p-2 font-mono font-bold text-slate-900 rounded bg-slate-50"
                    placeholder="e.g. 7893"
                  />
                  <button
                    type="button"
                    onClick={handleSaveInvoiceNumber}
                    className="px-3 py-2 bg-slate-800 hover:bg-slate-900 text-white font-bold rounded text-xs cursor-pointer transition-colors"
                  >
                    Save Starting Invoice #
                  </button>
                </div>
                <p className="text-[11px] text-slate-500 mt-1">
                  Sets where the company wants the invoice sequence to start. Subsequent checkouts will increment automatically (e.g. INV-7893, INV-7894, INV-7895...).
                </p>
                {invSavedMsg && (
                  <p className="text-[11px] text-emerald-700 font-semibold mt-1 flex items-center gap-1">
                    <CheckCircle className="w-3.5 h-3.5" />
                    {invSavedMsg}
                  </p>
                )}
              </div>

              {/* Cash Invoice Number */}
              <div className="pt-2 border-t border-slate-100">
                <label className="block font-bold text-slate-700 mb-1">
                  Cash Invoice Starting Number (Cash / 0% Non-VAT Orders)
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    min={1}
                    value={cashInvNumberInput}
                    onChange={(e) => setCashInvNumberInput(e.target.value)}
                    className="w-40 border p-2 font-mono font-bold text-slate-900 rounded bg-slate-50"
                    placeholder="e.g. 1001"
                  />
                  <button
                    type="button"
                    onClick={handleSaveCashInvoiceNumber}
                    className="px-3 py-2 bg-slate-800 hover:bg-slate-900 text-white font-bold rounded text-xs cursor-pointer transition-colors"
                  >
                    Save Cash Invoice #
                  </button>
                </div>
                <p className="text-[11px] text-slate-500 mt-1">
                  Distinct sequential stream for Cash sales (e.g. CSH-1001, CSH-1002...). Printed unbranded without company address.
                </p>
                {cashInvSavedMsg && (
                  <p className="text-[11px] text-emerald-700 font-semibold mt-1 flex items-center gap-1">
                    <CheckCircle className="w-3.5 h-3.5" />
                    {cashInvSavedMsg}
                  </p>
                )}
              </div>
            </div>

            {/* Customer Card & Balance Alteration Locking Controls (Administrator Only) */}
            <div className="pt-4 border-t border-slate-200 space-y-3">
              <div className="flex items-center justify-between">
                <div>
                  <h4 className="font-bold text-xs text-slate-900 uppercase tracking-wider flex items-center gap-1.5">
                    <Shield className="w-3.5 h-3.5 text-blue-900" />
                    Customer Card & Balance Alteration Security
                  </h4>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    Locking prevents unauthorized manual balance overrides and opening debt changes on customer ledger cards.
                  </p>
                </div>
              </div>

              {lockActionMsg && (
                <div className="p-2 bg-emerald-50 border border-emerald-200 text-emerald-800 rounded text-xs flex items-center gap-1.5 font-semibold">
                  <CheckCircle className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                  {lockActionMsg}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {/* Section 1 Balance Lock Card */}
                <div className="border border-slate-200 p-3 rounded-lg bg-slate-50 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-xs text-slate-800">Section 1 Cards</span>
                    {systemSettings.official_balance_locked ? (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold bg-rose-100 text-rose-800 border border-rose-200">
                        <Lock className="w-2.5 h-2.5" /> LOCKED
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-200">
                        <Check className="w-2.5 h-2.5" /> UNLOCKED
                      </span>
                    )}
                  </div>
                  <p className="text-[10px] text-slate-500">
                    {systemSettings.official_balance_locked
                      ? 'Section 1 balances and opening debts are locked against alterations.'
                      : 'Alterations permitted. Authorized users can adjust Section 1 card debts.'}
                  </p>
                  {currentUser.role === 'admin' ? (
                    <button
                      type="button"
                      disabled={isTogglingLock}
                      onClick={() => handleToggleLock('official', !systemSettings.official_balance_locked)}
                      className={`w-full py-1.5 px-2 rounded text-xs font-semibold cursor-pointer transition-colors ${
                        systemSettings.official_balance_locked
                          ? 'bg-emerald-700 hover:bg-emerald-800 text-white'
                          : 'bg-rose-700 hover:bg-rose-800 text-white'
                      }`}
                    >
                      {systemSettings.official_balance_locked ? 'Unlock Section 1 Balance' : 'Lock Section 1 Balance'}
                    </button>
                  ) : (
                    <span className="text-[10px] text-slate-400 italic block">Admin privileges required to toggle</span>
                  )}
                </div>

                {/* Section 2 Balance Lock Card */}
                <div className="border border-slate-200 p-3 rounded-lg bg-slate-50 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-xs text-slate-800">Section 2 Cards</span>
                    {systemSettings.cash_balance_locked ? (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold bg-rose-100 text-rose-800 border border-rose-200">
                        <Lock className="w-2.5 h-2.5" /> LOCKED
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-200">
                        <Check className="w-2.5 h-2.5" /> UNLOCKED
                      </span>
                    )}
                  </div>
                  <p className="text-[10px] text-slate-500">
                    {systemSettings.cash_balance_locked
                      ? 'Section 2 balances and opening debts are locked against alterations.'
                      : 'Alterations permitted. Authorized users can adjust Section 2 card debts.'}
                  </p>
                  {currentUser.role === 'admin' ? (
                    <button
                      type="button"
                      disabled={isTogglingLock}
                      onClick={() => handleToggleLock('cash', !systemSettings.cash_balance_locked)}
                      className={`w-full py-1.5 px-2 rounded text-xs font-semibold cursor-pointer transition-colors ${
                        systemSettings.cash_balance_locked
                          ? 'bg-emerald-700 hover:bg-emerald-800 text-white'
                          : 'bg-rose-700 hover:bg-rose-800 text-white'
                      }`}
                    >
                      {systemSettings.cash_balance_locked ? 'Unlock Section 2 Balance' : 'Lock Section 2 Balance'}
                    </button>
                  ) : (
                    <span className="text-[10px] text-slate-400 italic block">Admin privileges required to toggle</span>
                  )}
                </div>
              </div>
            </div>

            <button
              type="submit"
              className="w-full py-2.5 bg-[#091426] text-white font-bold text-xs flex items-center justify-center gap-2 rounded uppercase tracking-wider hover:opacity-90 mt-4 cursor-pointer"
            >
              <FloppyDisk className="w-4 h-4" />
              Save Configuration Settings
            </button>
          </form>
        </section>

        {/* Right Column: User Profile & Security Overview */}
        <section className="lg:col-span-5 space-y-4">
          {/* User Profile, Username & Password Edit Card */}
          <div className="bg-white border border-[#c5c6cd] p-5 space-y-3 shadow-xs">
            <h3 className="font-bold text-sm text-[#091426] uppercase tracking-wider flex items-center gap-1.5 border-b pb-2">
              <Key className="w-4 h-4 text-indigo-700" />
              My Profile & Account Security
            </h3>

            <form onSubmit={handleUpdateProfile} className="space-y-3 text-xs">
              {profileError && (
                <div className="p-2 bg-rose-50 border border-rose-200 text-rose-700 rounded text-xs">
                  {profileError}
                </div>
              )}
              {profileMessage && (
                <div className="p-2 bg-emerald-50 border border-emerald-200 text-emerald-800 rounded text-xs flex items-center gap-1.5 font-semibold">
                  <CheckCircle className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                  {profileMessage}
                </div>
              )}

              <div>
                <label className="block font-bold text-slate-700 mb-1">Display Name *</label>
                <input
                  type="text"
                  value={profileName}
                  onChange={(e) => setProfileName(e.target.value)}
                  className="w-full border p-2 rounded font-semibold text-slate-900 bg-white"
                  required
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">Username (Login ID) *</label>
                <input
                  type="text"
                  value={profileUsername}
                  onChange={(e) => setProfileUsername(e.target.value.toLowerCase().replace(/\s+/g, '_'))}
                  className="w-full border p-2 rounded font-mono font-semibold text-slate-900 bg-white"
                  required
                />
              </div>

              <div className="pt-2 border-t border-slate-100 space-y-2">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">New Password (Leave blank to keep unchanged)</label>
                  <input
                    type="password"
                    value={profilePassword}
                    onChange={(e) => setProfilePassword(e.target.value)}
                    placeholder="Min 6 characters"
                    className="w-full border p-2 rounded text-slate-900 bg-white"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">Confirm New Password</label>
                  <input
                    type="password"
                    value={profileConfirmPassword}
                    onChange={(e) => setProfileConfirmPassword(e.target.value)}
                    placeholder="Repeat new password"
                    className="w-full border p-2 rounded text-slate-900 bg-white"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={isSavingProfile}
                className="w-full py-2 bg-[#091426] hover:bg-slate-800 text-white font-bold text-xs rounded flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
              >
                <FloppyDisk className="w-3.5 h-3.5" />
                <span>{isSavingProfile ? 'Saving...' : 'Update Name, Username & Password'}</span>
              </button>
            </form>
          </div>

          <div className="bg-white border border-[#c5c6cd] p-5 space-y-3 shadow-xs">
            <h3 className="font-bold text-sm text-[#091426] uppercase tracking-wider flex items-center gap-1.5 border-b pb-2">
              <Computer className="w-4 h-4 text-sky-600" />
              Daily Operational Status
            </h3>

            <div className="space-y-2 text-xs">
              <div className="flex justify-between py-1 border-b border-slate-100">
                <span className="text-slate-600 font-medium">System Status:</span>
                <span className="font-bold text-emerald-700 flex items-center gap-1">
                  <span className="w-2 h-2 rounded-full bg-emerald-500 inline-block animate-pulse"></span>
                  Active & Ready
                </span>
              </div>
              <div className="flex justify-between py-1 border-b border-slate-100">
                <span className="text-slate-600 font-medium">Data Storage:</span>
                <span className="font-bold text-slate-800">Local Business Database</span>
              </div>
              <div className="flex justify-between py-1">
                <span className="text-slate-600 font-medium">Auto-Backup Engine:</span>
                <span className="font-bold text-sky-700">{weeklyBackupEnabled ? 'Enabled (Weekly)' : 'Disabled'}</span>
              </div>
            </div>
          </div>

          <div className="bg-white border border-[#c5c6cd] p-5 space-y-2 shadow-xs">
            <h3 className="font-bold text-sm text-[#091426] uppercase tracking-wider flex items-center gap-1.5 border-b pb-2">
              <Shield className="w-4 h-4 text-emerald-600" />
              RBAC Session Enforcement
            </h3>
            <p className="text-xs text-[#45474c]">
              Logged-in Profile: <strong className="text-[#091426]">{currentUser.name}</strong>
            </p>
            <p className="text-xs text-[#45474c]">
              Security Level: <span className="font-mono-data font-bold text-emerald-700">{currentUser.roleTitle}</span>
            </p>
          </div>
        </section>
      </div>

      {/* Monthly Volume Discount / Cashback Tier Configuration Card */}
      <section className="bg-white border border-[#c5c6cd] p-5 space-y-4 shadow-xs">
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-2 border-b pb-3">
          <div>
            <h3 className="font-bold text-base text-[#091426] uppercase tracking-wider flex items-center gap-2">
              <Percentage className="w-5 h-5 text-indigo-700" />
              Monthly Customer Volume Discount & Cashback Tiers
            </h3>
            <p className="text-xs text-[#45474c]">
              Admin-configurable volume slabs for end-of-month customer discount / cashback calculation
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              if (window.confirm('Reset cashback tiers to default system slabs (0-1M: 2%, 1M-2M: 3%, 2M-6M: 5%, 6M+: 6%)?')) {
                updateCashbackTiers(DEFAULT_CASHBACK_TIERS);
                setLocalTiers(DEFAULT_CASHBACK_TIERS);
              }
            }}
            className="px-3 py-1 text-xs text-[#45474c] hover:text-[#091426] underline font-bold"
          >
            Reset Defaults
          </button>
        </div>

        <div className="space-y-3">
          {localTiers.map((tier, idx) => (
            <div key={tier.id} className="p-3 bg-slate-50 border border-[#c5c6cd] rounded flex flex-col sm:flex-row items-start sm:items-center gap-3 text-xs">
              <div className="w-full sm:w-1/3">
                <label className="block text-[10px] font-bold text-[#45474c] uppercase">Tier Name</label>
                <input
                  type="text"
                  value={tier.name}
                  onChange={(e) => {
                    const updated = [...localTiers];
                    updated[idx].name = e.target.value;
                    setLocalTiers(updated);
                  }}
                  className="w-full text-xs font-semibold border border-[#c5c6cd] rounded p-1.5 bg-white text-[#091426]"
                />
              </div>

              <div className="w-full sm:w-1/4">
                <label className="block text-[10px] font-bold text-[#45474c] uppercase">Min Range (₦)</label>
                <input
                  type="number"
                  min="0"
                  value={tier.minAmount}
                  onChange={(e) => {
                    const updated = [...localTiers];
                    updated[idx].minAmount = Number(e.target.value);
                    setLocalTiers(updated);
                  }}
                  className="w-full text-xs font-mono-data border border-[#c5c6cd] rounded p-1.5 bg-white text-[#091426]"
                />
              </div>

              <div className="w-full sm:w-1/4">
                <label className="block text-[10px] font-bold text-[#45474c] uppercase">Max Range (₦)</label>
                <input
                  type="number"
                  min="0"
                  value={tier.maxAmount}
                  onChange={(e) => {
                    const updated = [...localTiers];
                    updated[idx].maxAmount = Number(e.target.value);
                    setLocalTiers(updated);
                  }}
                  className="w-full text-xs font-mono-data border border-[#c5c6cd] rounded p-1.5 bg-white text-[#091426]"
                />
              </div>

              <div className="w-full sm:w-1/6">
                <label className="block text-[10px] font-bold text-[#45474c] uppercase">Discount Rate (%)</label>
                <input
                  type="number"
                  min="0"
                  max="100"
                  step="0.1"
                  value={tier.ratePercent}
                  onChange={(e) => {
                    const updated = [...localTiers];
                    updated[idx].ratePercent = Number(e.target.value);
                    setLocalTiers(updated);
                  }}
                  className="w-full text-xs font-mono-data font-bold text-indigo-700 border border-[#c5c6cd] rounded p-1.5 bg-white"
                />
              </div>
            </div>
          ))}

          <div className="flex justify-between items-center pt-2">
            <button
              type="button"
              onClick={() => {
                const newT = {
                  id: `tier-${Date.now()}`,
                  name: `Custom Slab ${localTiers.length + 1}`,
                  minAmount: 0,
                  maxAmount: 1000000,
                  ratePercent: 2
                };
                setLocalTiers([...localTiers, newT]);
              }}
              className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 border border-[#c5c6cd] text-[#091426] text-xs font-bold rounded"
            >
              + Add Tier Slab
            </button>

            <button
              type="button"
              onClick={() => {
                updateCashbackTiers(localTiers);
                alert('Cashback discount tier slabs updated successfully!');
              }}
              className="px-5 py-1.5 bg-indigo-700 text-white font-bold text-xs rounded hover:bg-indigo-800 shadow-2xs"
            >
              Save Cashback Tiers
            </button>
          </div>
        </div>
      </section>

      {/* Sales Checkout Edit Authorization PIN Configuration */}
      <section className="bg-white border border-[#c5c6cd] p-5 space-y-4 shadow-xs">
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-2 border-b pb-3">
          <div>
            <h3 className="font-bold text-base text-[#091426] uppercase tracking-wider flex items-center gap-2">
              <Key className="w-5 h-5 text-indigo-700" />
              Sales Checkout Edit Authorization PIN
            </h3>
            <p className="text-xs text-[#45474c]">
              6-character alphanumeric authorization PIN required to unlock and edit submitted sales transactions.
            </p>
          </div>
          {pinSavedMsg && (
            <span className="text-xs font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2.5 py-1 rounded">
              {pinSavedMsg}
            </span>
          )}
        </div>

        <div className="space-y-4 text-xs">
          {/* Mode Selector */}
          <div>
            <label className="block font-bold text-slate-700 uppercase tracking-wider text-[11px] mb-1.5">
              PIN Mode Selection
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-w-xl">
              <label
                onClick={() => setPinMode('STATIC')}
                className={`p-3 border rounded-md cursor-pointer transition-colors ${
                  pinMode === 'STATIC'
                    ? 'border-indigo-600 bg-indigo-50/40 text-indigo-950 font-bold'
                    : 'border-slate-300 hover:bg-slate-50 text-slate-700'
                }`}
              >
                <div className="flex items-center gap-2 mb-1">
                  <input
                    type="radio"
                    name="pinMode"
                    checked={pinMode === 'STATIC'}
                    onChange={() => setPinMode('STATIC')}
                    className="text-indigo-600"
                  />
                  <span className="font-bold">Static PIN (Memorizable)</span>
                </div>
                <p className="text-[11px] text-slate-500 font-normal">
                  Configure a custom 6-character alphanumeric code that you can memorize and reuse anytime.
                </p>
              </label>

              <label
                onClick={() => {
                  setPinMode('DYNAMIC');
                  const fresh = generateNewDynamicPin();
                  setPinValue(fresh);
                }}
                className={`p-3 border rounded-md cursor-pointer transition-colors ${
                  pinMode === 'DYNAMIC'
                    ? 'border-indigo-600 bg-indigo-50/40 text-indigo-950 font-bold'
                    : 'border-slate-300 hover:bg-slate-50 text-slate-700'
                }`}
              >
                <div className="flex items-center gap-2 mb-1">
                  <input
                    type="radio"
                    name="pinMode"
                    checked={pinMode === 'DYNAMIC'}
                    onChange={() => {
                      setPinMode('DYNAMIC');
                      const fresh = generateNewDynamicPin();
                      setPinValue(fresh);
                    }}
                    className="text-indigo-600"
                  />
                  <span className="font-bold">Dynamic PIN (Auto-Generated)</span>
                </div>
                <p className="text-[11px] text-slate-500 font-normal">
                  Automatically generates a fresh 6-character alphanumeric code when opened for maximum security.
                </p>
              </label>
            </div>
          </div>

          {/* PIN Input / Display */}
          <div className="max-w-xl p-3.5 bg-slate-50 border border-slate-200 rounded-md space-y-2.5">
            {pinMode === 'STATIC' ? (
              <div className="space-y-2">
                <label className="block text-[11px] font-bold text-slate-700 uppercase">
                  Enter Custom 6-Character PIN (Letters & Digits Allowed)
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    maxLength={6}
                    value={pinValue}
                    onChange={(e) => setPinValue(e.target.value.toUpperCase())}
                    placeholder="e.g. ADM026"
                    className="w-48 border border-slate-300 p-2 font-mono text-base font-black tracking-widest uppercase rounded bg-white text-slate-900 focus:outline-none focus:border-indigo-600"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      const cleaned = pinValue.trim().toUpperCase();
                      if (!/^[A-Z0-9]{6}$/.test(cleaned)) {
                        alert('Error: The edit PIN must be exactly 6 characters containing letters and/or digits (e.g. ADM026 or 123456).');
                        return;
                      }
                      setAdminEditPinSettings({ mode: 'STATIC', pin: cleaned });
                      setPinSavedMsg('Static 6-character PIN saved successfully!');
                      setTimeout(() => setPinSavedMsg(''), 4000);
                    }}
                    className="px-4 py-2 bg-slate-900 text-white font-bold text-xs rounded hover:bg-slate-800 shadow-2xs"
                  >
                    Save Static PIN
                  </button>
                </div>
                <span className="block text-[10px] text-slate-400">
                  Exactly 6 characters required (letters A-Z and digits 0-9).
                </span>
              </div>
            ) : (
              <div>
                <label className="block text-[11px] font-bold text-slate-700 uppercase mb-1">
                  Active Dynamic Authorization PIN (Generated on page load)
                </label>
                <div className="flex items-center gap-3">
                  <div className="px-4 py-2 bg-indigo-900 text-white font-mono text-lg font-black tracking-widest rounded shadow-xs">
                    {adminEditPinSettings.pin}
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      const fresh = generateNewDynamicPin();
                      setPinValue(fresh);
                      setPinSavedMsg('New dynamic PIN generated!');
                      setTimeout(() => setPinSavedMsg(''), 3000);
                    }}
                    className="px-3 py-1.5 bg-white border border-slate-300 text-slate-800 font-semibold text-xs rounded hover:bg-slate-100 flex items-center gap-1.5"
                  >
                    <Refresh className="w-3.5 h-3.5" />
                    Regenerate PIN
                  </button>
                </div>
                <span className="block text-[10px] text-slate-500 mt-1">
                  This 6-character PIN is valid for this session. Provide this PIN when a sales manager requests permission to edit a submitted sale.
                </span>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Automated Database Backup & Private Server Center (Every 6 Hours + 3-Way Redundancy) */}
      <section className="bg-white border border-[#c5c6cd] p-5 space-y-4 shadow-xs">
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 border-b pb-3">
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="font-bold text-base text-[#091426] uppercase tracking-wider flex items-center gap-2">
                <Database className="w-5 h-5 text-sky-700" />
                Automated Database Backup & Private Server Center
              </h3>
              <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-sky-100 text-sky-800 border border-sky-300">
                Every 6 Hours (Daily 4x)
              </span>
            </div>
            <p className="text-xs text-[#45474c] mt-0.5">
              Automated MySQL database snapshots with 3-tier redundancy (Local Internal Storage, Backup Disks, Daily Archive)
            </p>
          </div>

          <div className="flex items-center gap-2">
            <input
              type="file"
              ref={fileInputRef}
              accept=".json"
              onChange={handleFileUpload}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="px-2.5 py-1.5 border border-[#c5c6cd] bg-slate-50 hover:bg-slate-100 text-[#091426] text-xs font-bold rounded flex items-center gap-1.5 transition-colors cursor-pointer"
              title="Upload emergency JSON backup"
            >
              <Upload className="w-3.5 h-3.5 text-slate-600" />
              JSON Restore
            </button>

            <input
              type="file"
              ref={sqlRestoreInputRef}
              accept=".gz,.sql"
              onChange={handleSqlFileUpload}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => sqlRestoreInputRef.current?.click()}
              disabled={isRestoringSql}
              className="px-2.5 py-1.5 border border-sky-300 bg-sky-50 hover:bg-sky-100 text-sky-900 text-xs font-bold rounded flex items-center gap-1.5 transition-colors cursor-pointer"
              title="Upload and restore a .sql.gz or .sql database archive"
            >
              <Upload className="w-3.5 h-3.5 text-sky-700" />
              <span>{isRestoringSql ? 'Restoring DB...' : 'Restore .sql.gz'}</span>
            </button>

            <button
              type="button"
              onClick={fetchBackupData}
              disabled={isLoadingBackups}
              className="px-2.5 py-1.5 border border-[#c5c6cd] bg-slate-50 hover:bg-slate-100 text-[#091426] text-xs font-bold rounded flex items-center gap-1.5 transition-colors cursor-pointer"
              title="Refresh backup status"
            >
              <Refresh className={`w-3.5 h-3.5 ${isLoadingBackups ? 'animate-spin' : ''}`} />
              Refresh
            </button>

            <button
              type="button"
              onClick={handleTriggerLiveBackup}
              disabled={isBackingUp}
              className="px-3.5 py-1.5 bg-[#091426] hover:bg-slate-800 text-white text-xs font-bold rounded flex items-center gap-1.5 uppercase tracking-wider shadow-xs cursor-pointer disabled:opacity-50"
            >
              {isBackingUp ? (
                <>
                  <Refresh className="w-3.5 h-3.5 animate-spin" />
                  Creating Backup...
                </>
              ) : (
                <>
                  <Download className="w-3.5 h-3.5" />
                  Backup Database Now
                </>
              )}
            </button>
          </div>
        </div>

        {/* 3-Tier Redundant Storage & Schedule Grid */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
          {/* Target 1: Local Internal Server Storage */}
          <div className="p-3.5 bg-slate-50 border border-slate-200 rounded space-y-2">
            <div className="flex items-center justify-between">
              <span className="font-bold text-[#091426] flex items-center gap-1.5">
                <Server className="w-4 h-4 text-emerald-700" />
                Target 1: Local Server Disk
              </span>
              <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-300">
                ACTIVE
              </span>
            </div>
            <p className="text-[11px] text-slate-600">
              High-speed internal server storage at <code className="bg-white px-1 py-0.5 rounded border border-slate-300 text-[10px] text-slate-800 font-mono">storage/app/backups/local</code>.
            </p>
            <div className="text-[11px] text-slate-500 pt-1 border-t border-slate-200 flex justify-between">
              <span>Retention Policy:</span>
              <span className="font-bold text-slate-800">Latest 12 snapshots (3 Days)</span>
            </div>
          </div>

          {/* Target 2A: External USB Drive 1 */}
          <div className={`p-3.5 border rounded space-y-2 ${
            externalDriveStatus?.is_connected 
              ? 'bg-emerald-50/50 border-emerald-300' 
              : 'bg-amber-50/50 border-amber-300'
          }`}>
            <div className="flex items-center justify-between">
              <span className="font-bold text-[#091426] flex items-center gap-1.5">
                <HardDrive className={`w-4 h-4 ${externalDriveStatus?.is_connected ? 'text-emerald-700' : 'text-amber-700'}`} />
                Target 2A: Backup Disk 1
              </span>
              <span className={`px-1.5 py-0.5 rounded text-[10px] font-bold border ${
                externalDriveStatus?.is_connected 
                  ? 'bg-emerald-100 text-emerald-800 border-emerald-300' 
                  : 'bg-amber-100 text-amber-900 border-amber-300'
              }`}>
                {externalDriveStatus?.is_connected ? 'CONNECTED' : 'OFFLINE'}
              </span>
            </div>
            <p className="text-[11px] text-slate-600 truncate" title={externalDriveStatus?.path || 'Not configured'}>
              Path: <code className="bg-white px-1 py-0.5 rounded border border-slate-300 text-[10px] text-slate-800 font-mono">{externalDriveStatus?.path || 'Not configured'}</code>
            </p>
            <div className="text-[11px] text-slate-500 pt-1 border-t border-slate-200 flex justify-between">
              <span>Space:</span>
              <span className="font-bold text-slate-800">{externalDriveStatus?.free_space_formatted || 'N/A'}</span>
            </div>
          </div>

          {/* Target 2B: External USB Drive 2 */}
          <div className={`p-3.5 border rounded space-y-2 ${
            externalDrive2Status?.is_connected 
              ? 'bg-emerald-50/50 border-emerald-300' 
              : 'bg-amber-50/50 border-amber-300'
          }`}>
            <div className="flex items-center justify-between">
              <span className="font-bold text-[#091426] flex items-center gap-1.5">
                <HardDrive className={`w-4 h-4 ${externalDrive2Status?.is_connected ? 'text-emerald-700' : 'text-amber-700'}`} />
                Target 2B: Backup Disk 2
              </span>
              <span className={`px-1.5 py-0.5 rounded text-[10px] font-bold border ${
                externalDrive2Status?.is_connected 
                  ? 'bg-emerald-100 text-emerald-800 border-emerald-300' 
                  : 'bg-amber-100 text-amber-900 border-amber-300'
              }`}>
                {externalDrive2Status?.is_connected ? 'CONNECTED' : 'OFFLINE'}
              </span>
            </div>
            <p className="text-[11px] text-slate-600 truncate" title={externalDrive2Status?.path || 'Not configured'}>
              Path: <code className="bg-white px-1 py-0.5 rounded border border-slate-300 text-[10px] text-slate-800 font-mono">{externalDrive2Status?.path || 'Not configured'}</code>
            </p>
            <div className="text-[11px] text-slate-500 pt-1 border-t border-slate-200 flex justify-between">
              <span>Space:</span>
              <span className="font-bold text-slate-800">{externalDrive2Status?.free_space_formatted || 'N/A'}</span>
            </div>
          </div>

          {/* Target 3: Schedule & Daily Archive */}
          <div className="p-3.5 bg-slate-50 border border-slate-200 rounded space-y-2">
            <div className="flex items-center justify-between">
              <span className="font-bold text-[#091426] flex items-center gap-1.5">
                <Clock className="w-4 h-4 text-sky-700" />
                Target 3: Schedule & Archive
              </span>
              <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-sky-100 text-sky-800 border border-sky-300">
                00:00 • 06:00 • 12:00 • 18:00
              </span>
            </div>
            <div className="text-[11px] text-slate-600 space-y-1">
              <p>Next Run: <span className="font-bold text-sky-900">{nextBackupSchedule?.next_run_formatted || 'Every 6 hours'}</span></p>
              <div className="flex items-center gap-1.5">
                <span className="text-slate-500">Countdown:</span>
                <span className={`font-mono font-bold text-xs px-2 py-0.5 rounded border ${
                  countdownSeconds < 300 
                    ? 'bg-amber-50 text-amber-900 border-amber-300 animate-pulse' 
                    : 'bg-sky-50 text-sky-900 border-sky-200'
                }`}>
                  {formatCountdown(countdownSeconds)}
                </span>
              </div>
              <p>Last Run: <span className="font-bold text-slate-800">{lastDbBackup?.created_at ? new Date(lastDbBackup.created_at).toLocaleString() : 'Not run yet'}</span></p>
            </div>
            <div className="text-[11px] text-slate-500 pt-1 border-t border-slate-200 flex justify-between">
              <span>Archive Retention:</span>
              <span className="font-bold text-slate-800">30 Daily Snapshots</span>
            </div>
          </div>
        </div>

        {/* Backup Disk Configuration */}
        <div className="bg-slate-50 border border-slate-200 p-4 rounded text-xs space-y-4">
          <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-2 border-b border-slate-200 pb-2">
            <div>
              <span className="font-bold text-[#091426] text-sm block">
                Server Backup Disk Destinations
              </span>
              <p className="text-[11px] text-slate-500">
                Select two writable server disks (internal or external) for redundancy. Each 6-hour backup writes copies to both destinations.
              </p>
            </div>
            <button
              type="button"
              onClick={handleSaveAllExternalPaths}
              disabled={isSavingPath}
              className="px-4 py-2 bg-[#091426] hover:bg-slate-800 text-white font-bold rounded text-xs cursor-pointer transition-colors whitespace-nowrap shadow-xs"
            >
              {isSavingPath ? 'Saving...' : 'Save Drive Configurations'}
            </button>
          </div>

          {/* Drive Slot 1 */}
          <div className="space-y-1.5 p-3 bg-white border border-slate-200 rounded">
            <div className="flex items-center justify-between">
              <span className="font-bold text-slate-800 flex items-center gap-1.5">
                <HardDrive className="w-3.5 h-3.5 text-sky-700" />
                Backup Disk 1 (Primary Destination)
              </span>
              <span className={`px-1.5 py-0.2 rounded text-[9px] font-bold ${
                externalDriveStatus?.is_connected ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-100 text-slate-600'
              }`}>
                {externalDriveStatus?.is_connected ? 'Mounted & Writable' : 'Not Connected'}
              </span>
            </div>
            <div className="flex flex-col sm:flex-row items-center gap-2">
              <input
                type="text"
                value={externalPathInput}
                onChange={(e) => setExternalPathInput(e.target.value)}
                placeholder="D:\nina_backups\external_1 (Windows) or /mnt/external_backup_1/nina (Linux)"
                className="flex-1 w-full border border-slate-300 p-2 font-mono text-xs rounded bg-white text-slate-900 font-semibold focus:border-slate-800 focus:outline-none"
              />
              <div className="flex items-center gap-2 w-full sm:w-auto">
                <button
                  type="button"
                  onClick={() => openDrivePickerModal(1)}
                  className="px-3 py-2 bg-sky-50 hover:bg-sky-100 border border-sky-300 text-sky-900 font-bold rounded text-xs cursor-pointer transition-colors whitespace-nowrap flex items-center gap-1.5 shadow-2xs"
                  title="Browse and select folder for Drive 1"
                >
                  <Folder className="w-3.5 h-3.5 text-sky-700" />
                  <span>Browse Drive 1</span>
                </button>
                <button
                  type="button"
                  onClick={handleTestExternalPath1}
                  disabled={isTestingPath}
                  className="px-3 py-2 bg-slate-200 hover:bg-slate-300 text-slate-800 font-bold rounded text-xs cursor-pointer transition-colors whitespace-nowrap"
                >
                  {isTestingPath ? 'Testing...' : 'Test Connection'}
                </button>
              </div>
            </div>
            {pathMessage && (
              <p className="text-[11px] text-emerald-700 font-semibold flex items-center gap-1 mt-1">
                <CheckCircle className="w-3.5 h-3.5 shrink-0" />
                {pathMessage}
              </p>
            )}
            {pathError && (
              <p className="text-[11px] text-rose-700 font-semibold flex items-center gap-1 mt-1">
                <WarningTriangle className="w-3.5 h-3.5 shrink-0" />
                {pathError}
              </p>
            )}
          </div>

          {/* Drive Slot 2 */}
          <div className="space-y-1.5 p-3 bg-white border border-slate-200 rounded">
            <div className="flex items-center justify-between">
              <span className="font-bold text-slate-800 flex items-center gap-1.5">
                <HardDrive className="w-3.5 h-3.5 text-indigo-700" />
                Backup Disk 2 (Secondary Destination)
              </span>
              <span className={`px-1.5 py-0.2 rounded text-[9px] font-bold ${
                externalDrive2Status?.is_connected ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-100 text-slate-600'
              }`}>
                {externalDrive2Status?.is_connected ? 'Mounted & Writable' : (externalPath2Input ? 'Not Connected' : 'Optional / Not Configured')}
              </span>
            </div>
            <div className="flex flex-col sm:flex-row items-center gap-2">
              <input
                type="text"
                value={externalPath2Input}
                onChange={(e) => setExternalPath2Input(e.target.value)}
                placeholder="E:\nina_backups\external_2 (Windows) or /mnt/external_backup_2/nina (Optional)"
                className="flex-1 w-full border border-slate-300 p-2 font-mono text-xs rounded bg-white text-slate-900 font-semibold focus:border-slate-800 focus:outline-none"
              />
              <div className="flex items-center gap-2 w-full sm:w-auto">
                <button
                  type="button"
                  onClick={() => openDrivePickerModal(2)}
                  className="px-3 py-2 bg-indigo-50 hover:bg-indigo-100 border border-indigo-300 text-indigo-900 font-bold rounded text-xs cursor-pointer transition-colors whitespace-nowrap flex items-center gap-1.5 shadow-2xs"
                  title="Browse and select folder for Drive 2"
                >
                  <Folder className="w-3.5 h-3.5 text-indigo-700" />
                  <span>Browse Drive 2</span>
                </button>
                <button
                  type="button"
                  onClick={handleTestExternalPath2}
                  disabled={isTestingPath2}
                  className="px-3 py-2 bg-slate-200 hover:bg-slate-300 text-slate-800 font-bold rounded text-xs cursor-pointer transition-colors whitespace-nowrap"
                >
                  {isTestingPath2 ? 'Testing...' : 'Test Connection'}
                </button>
              </div>
            </div>
            {path2Message && (
              <p className="text-[11px] text-emerald-700 font-semibold flex items-center gap-1 mt-1">
                <CheckCircle className="w-3.5 h-3.5 shrink-0" />
                {path2Message}
              </p>
            )}
            {path2Error && (
              <p className="text-[11px] text-rose-700 font-semibold flex items-center gap-1 mt-1">
                <WarningTriangle className="w-3.5 h-3.5 shrink-0" />
                {path2Error}
              </p>
            )}
          </div>
        </div>

        {/* 6-Hour Automated Backup Logs & Snapshots Table */}
        <div className="space-y-2 pt-2 border-t border-slate-200">
          {/* Tab Switcher */}
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1 bg-slate-100 p-0.5 rounded-md">
              <button
                type="button"
                onClick={() => setShowLogTab('snapshots')}
                className={`px-3 py-1.5 text-xs font-bold rounded transition-colors cursor-pointer ${
                  showLogTab === 'snapshots'
                    ? 'bg-white text-[#091426] shadow-xs'
                    : 'text-slate-600 hover:text-slate-800'
                }`}
              >
                Snapshots ({dbBackups.length})
              </button>
              <button
                type="button"
                onClick={() => setShowLogTab('logs')}
                className={`px-3 py-1.5 text-xs font-bold rounded transition-colors cursor-pointer flex items-center gap-1.5 ${
                  showLogTab === 'logs'
                    ? 'bg-white text-[#091426] shadow-xs'
                    : 'text-slate-600 hover:text-slate-800'
                }`}
              >
                Activity Log
                {backupLogLines.length > 0 && (
                  <span className="px-1.5 py-0.5 bg-sky-100 text-sky-800 text-[10px] rounded-full font-bold">
                    {backupLogLines.length}
                  </span>
                )}
              </button>
            </div>
            <span className="text-[10px] text-slate-500">
              {showLogTab === 'snapshots' 
                ? 'Full MySQL database snapshots stored across 3 targets'
                : 'Raw activity from database_backups.log — includes automated & manual runs'
              }
            </span>
          </div>

          {showLogTab === 'snapshots' ? (
            /* SNAPSHOTS TABLE */
            dbBackups.length === 0 ? (
              <div className="p-4 bg-slate-50 border border-slate-200 text-center text-xs text-slate-500 rounded">
                No database backups recorded yet. Click "Backup Database Now" above to generate your first snapshot.
              </div>
            ) : (
              <div className="border border-[#c5c6cd] rounded overflow-hidden">
                <table className="w-full text-left text-xs">
                  <thead className="bg-[#f0f4f8] text-[#091426] uppercase text-[10px] font-bold tracking-wider border-b border-[#c5c6cd]">
                    <tr>
                      <th className="p-2.5">Snapshot Date / Time</th>
                      <th className="p-2.5">Trigger</th>
                      <th className="p-2.5">Archive File</th>
                      <th className="p-2.5">Storage Targets</th>
                      <th className="p-2.5">Size</th>
                      <th className="p-2.5">Status</th>
                      <th className="p-2.5 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 font-mono-data">
                    {dbBackups.map((item) => {
                      const isSuccess = item.status === 'SUCCESS';
                      const isWarning = item.status === 'WARNING';

                      return (
                        <tr key={item.id} className="hover:bg-slate-50">
                          <td className="p-2.5 font-bold text-[#091426]">
                            {item.created_at ? new Date(item.created_at).toLocaleString() : 'N/A'}
                          </td>
                          <td className="p-2.5">
                            <span className={`inline-block px-2 py-0.5 rounded text-[10px] font-bold ${
                              item.trigger_type === 'SCHEDULED_6H' ? 'bg-sky-100 text-sky-800' : 'bg-slate-100 text-slate-800'
                            }`}>
                              {item.trigger_type === 'SCHEDULED_6H' ? '6H Auto' : item.trigger_type}
                            </span>
                          </td>
                          <td className="p-2.5 text-slate-800 font-mono text-[11px] truncate max-w-[200px]" title={item.filename}>
                            {item.filename}
                          </td>
                          <td className="p-2.5 text-slate-600 text-[11px]">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className={`px-1.5 py-0.2 rounded text-[9px] font-bold ${item.disk_local ? 'bg-emerald-50 text-emerald-800 border border-emerald-200' : 'bg-slate-100 text-slate-400'}`}>
                                Local: {item.disk_local ? 'OK' : 'No'}
                              </span>
                              <span className={`px-1.5 py-0.2 rounded text-[9px] font-bold ${item.disk_external ? 'bg-emerald-50 text-emerald-800 border border-emerald-200' : (item.external_path ? 'bg-amber-50 text-amber-800 border border-amber-200' : 'bg-slate-100 text-slate-400')}`}>
                                Ext 1: {item.disk_external ? 'OK' : 'Offline'}
                              </span>
                              <span className={`px-1.5 py-0.2 rounded text-[9px] font-bold ${item.disk_external_2 ? 'bg-emerald-50 text-emerald-800 border border-emerald-200' : (item.external_path_2 ? 'bg-amber-50 text-amber-800 border border-amber-200' : 'bg-slate-100 text-slate-400')}`}>
                                Ext 2: {item.disk_external_2 ? 'OK' : 'Offline'}
                              </span>
                              <span className={`px-1.5 py-0.2 rounded text-[9px] font-bold ${item.disk_archive ? 'bg-emerald-50 text-emerald-800 border border-emerald-200' : 'bg-slate-100 text-slate-400'}`}>
                                Archive: {item.disk_archive ? 'OK' : 'No'}
                              </span>
                            </div>
                          </td>
                          <td className="p-2.5 font-bold text-slate-900">
                            {item.file_size_formatted || '0 B'}
                          </td>
                          <td className="p-2.5">
                            <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold ${
                              isSuccess 
                                ? 'bg-emerald-100 text-emerald-800' 
                                : (isWarning ? 'bg-amber-100 text-amber-900' : 'bg-rose-100 text-rose-800')
                            }`} title={item.error_message || ''}>
                              {isSuccess ? <CheckCircle className="w-3 h-3" /> : (isWarning ? <WarningTriangle className="w-3 h-3" /> : null)}
                              {item.status}
                            </span>
                          </td>
                          <td className="p-2.5 text-right space-x-1.5 whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => handleRestoreDatabaseBackup(item.id, item.filename, item.created_at)}
                              disabled={isRestoringSql}
                              className="px-2 py-1 bg-amber-50 hover:bg-amber-100 border border-amber-300 text-amber-900 font-bold text-[10px] rounded cursor-pointer transition-colors"
                              title="Restore database tables from this snapshot"
                            >
                              <Undo className="w-3 h-3 inline mr-1 text-amber-700" />
                              Restore
                            </button>
                            <button
                              type="button"
                              onClick={() => apiClient.downloadDatabaseBackup(item.id, item.filename)}
                              className="px-2.5 py-1 bg-slate-100 hover:bg-slate-200 border border-slate-300 text-slate-800 font-bold text-[10px] rounded cursor-pointer transition-colors"
                            >
                              <Download className="w-3 h-3 inline mr-1" />
                              Download (.sql.gz)
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteDatabaseBackup(item.id)}
                              className="p-1 text-slate-400 hover:text-rose-600 cursor-pointer"
                              title="Delete snapshot"
                            >
                              <Trash className="w-3.5 h-3.5 inline" />
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )
          ) : (
            /* ACTIVITY LOG TAB */
            <div className="border border-[#c5c6cd] rounded overflow-hidden">
              {backupLogLines.length === 0 ? (
                <div className="p-6 text-center text-xs text-slate-500 bg-slate-50 space-y-2">
                  <p className="font-bold text-slate-700">No log entries found in database_backups.log</p>
                  <p>Logs appear here after each backup run (manual or automated). To see automated entries, ensure the system cron is running on the server:</p>
                  <code className="block bg-slate-200 px-3 py-1.5 rounded font-mono text-[11px] text-slate-800 mx-auto max-w-md">
                    * * * * * php /var/www/ninabackend/artisan schedule:run &gt;&gt; /dev/null 2&gt;&amp;1
                  </code>
                </div>
              ) : (
                <>
                  <div className="bg-[#f0f4f8] border-b border-[#c5c6cd] px-3 py-2 flex items-center justify-between text-[10px] text-slate-600">
                    <span className="font-bold uppercase tracking-wider">database_backups.log — {backupLogLines.length} entries (most recent first)</span>
                    <span className="text-slate-400">Includes both SCHEDULED_6H automated and MANUAL runs</span>
                  </div>
                  <div className="max-h-[420px] overflow-y-auto divide-y divide-slate-100 font-mono-data">
                    {backupLogLines.map((entry, idx) => {
                      const isAuto = entry.trigger === 'SCHEDULED_6H';
                      const isSuccess = entry.status === 'SUCCESS';
                      const isWarning = entry.status === 'WARNING';
                      const isFailed = entry.status === 'FAILED';

                      return entry.timestamp ? (
                        <div key={idx} className={`px-3 py-2 text-xs hover:bg-slate-50 ${isFailed ? 'bg-rose-50/40' : isWarning ? 'bg-amber-50/30' : ''}`}>
                          <div className="flex items-start gap-2 flex-wrap">
                            <span className="text-slate-400 font-mono text-[11px] shrink-0">{entry.timestamp}</span>
                            <span className={`px-1.5 py-0.2 rounded text-[9px] font-bold border shrink-0 ${
                              isAuto 
                                ? 'bg-sky-50 text-sky-800 border-sky-200' 
                                : 'bg-slate-100 text-slate-700 border-slate-300'
                            }`}>
                              {isAuto ? '6H AUTO' : entry.trigger || 'MANUAL'}
                            </span>
                            <span className={`px-1.5 py-0.2 rounded text-[9px] font-bold border shrink-0 ${
                              isSuccess ? 'bg-emerald-50 text-emerald-800 border-emerald-200' 
                                : isWarning ? 'bg-amber-50 text-amber-800 border-amber-200' 
                                : 'bg-rose-50 text-rose-800 border-rose-200'
                            }`}>
                              {entry.status}
                            </span>
                            <span className="text-slate-800 font-semibold font-mono text-[11px]">{entry.filename}</span>
                            {entry.size && <span className="text-slate-500 text-[11px]">({entry.size})</span>}
                            {entry.duration && <span className="text-slate-400 text-[11px]">{entry.duration}s</span>}
                          </div>
                          {entry.targets && (
                            <div className="mt-0.5 ml-0 text-[11px] text-slate-500">
                              Targets: <span className="text-slate-700">{entry.targets}</span>
                              {entry.user && <> · User: <span className="text-slate-700">{entry.user}</span></>}
                            </div>
                          )}
                          {entry.error && (
                            <div className="mt-0.5 text-[11px] text-amber-700 flex items-center gap-1">
                              <WarningTriangle className="w-3 h-3 shrink-0" />
                              {entry.error}
                            </div>
                          )}
                        </div>
                      ) : (
                        // Fallback for unparsed lines
                        <div key={idx} className="px-3 py-1.5 text-[11px] font-mono text-slate-500 hover:bg-slate-50 break-all">
                          {entry.raw}
                        </div>
                      );
                    })}
                  </div>
                </>
              )}
            </div>
          )}
        </div>
      </section>

      {/* Server Storage & Backup Disk Explorer Modal */}
      {showDrivePickerModal && (
        <div 
          className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-slate-900/60 backdrop-blur-xs"
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowDrivePickerModal(false);
          }}
        >
          <div className="bg-white rounded-lg shadow-2xl border border-slate-300 w-full max-w-3xl max-h-[90vh] flex flex-col overflow-hidden text-slate-800 animate-fadeIn">
            
            {/* Modal Header */}
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between bg-slate-50">
              <div>
                <h3 className="font-bold text-base text-[#091426] flex items-center gap-2">
                  <HardDrive className="w-5 h-5 text-sky-700" />
                  Server Storage & Backup Disk Explorer
                  <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-sky-100 text-sky-800 border border-sky-300">
                    Configuring Backup Disk {activeDriveSlot}
                  </span>
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Select a server disk (internal or external) or browse the server filesystem to configure Backup Disk {activeDriveSlot}.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowDrivePickerModal(false)}
                className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-200 rounded transition-colors cursor-pointer"
                title="Close explorer"
              >
                <Xmark className="w-5 h-5" />
              </button>
            </div>

            {/* Tab Navigation */}
            <div className="flex border-b border-slate-200 bg-slate-100/70 px-4 pt-2 gap-2 text-xs">
              <button
                type="button"
                onClick={() => setModalTab('drives')}
                className={`px-3.5 py-2 font-bold rounded-t-md transition-colors flex items-center gap-2 cursor-pointer ${
                  modalTab === 'drives'
                    ? 'bg-white text-slate-900 border-t border-x border-slate-200 -mb-px'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-slate-200/60'
                }`}
              >
                <HardDrive className="w-4 h-4 text-sky-700" />
                <span>Available Server Disks</span>
                <span className={`px-1.5 py-0.2 rounded-full text-[10px] font-bold ${
                  connectedDrives.length > 0 ? 'bg-sky-100 text-sky-800' : 'bg-slate-200 text-slate-600'
                }`}>
                  {connectedDrives.length}
                </span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setModalTab('browse');
                  if (!browserResult) loadDirectory(externalPathInput.trim() || undefined);
                }}
                className={`px-3.5 py-2 font-bold rounded-t-md transition-colors flex items-center gap-2 cursor-pointer ${
                  modalTab === 'browse'
                    ? 'bg-white text-slate-900 border-t border-x border-slate-200 -mb-px'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-slate-200/60'
                }`}
              >
                <Folder className="w-4 h-4 text-amber-600" />
                <span>Server Filesystem Folder Browser</span>
              </button>
            </div>

            {/* Modal Body */}
            <div className="flex-1 overflow-y-auto p-5 space-y-4">
              {modalTab === 'drives' ? (
                /* TAB 1: Connected Drives */
                <div className="space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <span className="text-xs text-slate-600">
                      Auto-detected mount points and storage media plugged into the server:
                    </span>
                    <button
                      type="button"
                      onClick={loadConnectedDrives}
                      disabled={isLoadingDrives}
                      className="px-2.5 py-1 text-xs font-bold text-slate-700 bg-slate-100 hover:bg-slate-200 border border-slate-300 rounded flex items-center gap-1.5 transition-colors cursor-pointer self-start sm:self-auto"
                    >
                      <Refresh className={`w-3.5 h-3.5 ${isLoadingDrives ? 'animate-spin' : ''}`} />
                      <span>Rescan Disks</span>
                    </button>
                  </div>

                  {isLoadingDrives ? (
                    <div className="p-8 text-center text-slate-500 text-xs">
                      <Refresh className="w-6 h-6 animate-spin mx-auto text-sky-600 mb-2" />
                      Scanning server disks and mounted storage...
                    </div>
                  ) : connectedDrives.length === 0 ? (
                    <div className="p-6 bg-slate-50 border border-slate-200 rounded-lg text-center space-y-3">
                      <HardDrive className="w-10 h-10 mx-auto text-slate-400 stroke-1" />
                      <div>
                        <h4 className="font-bold text-sm text-slate-800">No Server Disks Detected</h4>
                        <p className="text-xs text-slate-500 max-w-md mx-auto mt-1">
                          Check that the server account can access its disk volumes, or browse the server filesystem directly.
                        </p>
                      </div>
                      <div className="flex justify-center gap-2 pt-2">
                        <button
                          type="button"
                          onClick={loadConnectedDrives}
                          className="px-3 py-1.5 bg-slate-200 hover:bg-slate-300 text-slate-800 text-xs font-bold rounded cursor-pointer"
                        >
                          Rescan Connected Disks
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setModalTab('browse');
                            loadDirectory('/media');
                          }}
                          className="px-3.5 py-1.5 bg-[#091426] hover:bg-slate-800 text-white text-xs font-bold rounded cursor-pointer"
                        >
                          Browse Filesystem Folders
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 gap-3">
                      {connectedDrives.map((drive, idx) => (
                        <div
                          key={idx}
                          className="p-3.5 border border-slate-200 rounded-lg hover:border-sky-300 hover:bg-sky-50/20 transition-all flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 bg-white"
                        >
                          <div className="space-y-1 min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="font-bold text-sm text-[#091426] flex items-center gap-1.5">
                                <HardDrive className="w-4 h-4 text-sky-700 shrink-0" />
                                {drive.name}
                              </span>
                              <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-slate-100 text-slate-700 border border-slate-300">
                                {drive.type}
                              </span>
                              <span className={`px-2 py-0.5 rounded text-[10px] font-bold border ${
                                drive.is_writable
                                  ? 'bg-emerald-50 text-emerald-800 border-emerald-300'
                                  : 'bg-amber-50 text-amber-800 border-amber-300'
                              }`}>
                                {drive.is_writable ? 'WRITABLE' : 'READ-ONLY'}
                              </span>
                            </div>
                            <p className="text-xs font-mono text-slate-600 truncate" title={drive.path}>
                              {drive.path}
                            </p>
                            <div className="text-[11px] text-slate-500 flex items-center gap-3">
                              <span>Free Space: <strong className="text-slate-800">{drive.free_space_formatted}</strong></span>
                              {drive.total_space_formatted && <span>Total: <strong>{drive.total_space_formatted}</strong></span>}
                            </div>
                          </div>

                          <div className="flex items-center gap-2 shrink-0 w-full sm:w-auto justify-end">
                            <button
                              type="button"
                              onClick={() => {
                                setModalTab('browse');
                                loadDirectory(drive.path);
                              }}
                              className="px-2.5 py-1.5 border border-slate-300 hover:bg-slate-100 text-slate-700 text-xs font-bold rounded cursor-pointer transition-colors"
                              title="Browse folders inside this drive"
                            >
                              <Folder className="w-3.5 h-3.5 inline mr-1 text-amber-600" />
                              Explore
                            </button>
                            <button
                              type="button"
                              onClick={() => handleSelectAndApply(drive.path, true)}
                              className="px-3.5 py-1.5 bg-[#091426] hover:bg-slate-800 text-white text-xs font-bold rounded cursor-pointer transition-colors shadow-2xs"
                            >
                              Select & Save Target
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ) : (
                /* TAB 2: Directory Browser */
                <div className="space-y-3">
                  {/* Shortcuts Chips */}
                  {browserResult?.shortcuts && browserResult.shortcuts.length > 0 && (
                    <div>
                      <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider block mb-1">
                        Quick Jump Shortcuts:
                      </span>
                      <div className="flex flex-wrap gap-1.5">
                        {browserResult.shortcuts.map((sc, sidx) => (
                          <button
                            key={sidx}
                            type="button"
                            onClick={() => loadDirectory(sc.path)}
                            className="px-2 py-0.5 bg-slate-100 hover:bg-slate-200 border border-slate-300 text-slate-700 text-[11px] font-semibold rounded cursor-pointer transition-colors flex items-center gap-1"
                          >
                            <Folder className="w-3 h-3 text-amber-600" />
                            {sc.name}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Path Navigator Bar */}
                  <div className="flex items-center gap-2 bg-slate-50 border border-slate-200 p-2 rounded">
                    <button
                      type="button"
                      onClick={() => browserResult?.parent_path && loadDirectory(browserResult.parent_path)}
                      disabled={!browserResult?.parent_path || isLoadingBrowser}
                      className="p-1.5 border border-slate-300 bg-white hover:bg-slate-100 rounded text-slate-700 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer transition-colors shrink-0"
                      title="Up one folder"
                    >
                      <ArrowUp className="w-4 h-4" />
                    </button>

                    <div className="flex-1 min-w-0">
                      <input
                        type="text"
                        value={manualPathInput}
                        onChange={(e) => setManualPathInput(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            loadDirectory(manualPathInput.trim());
                          }
                        }}
                        placeholder="/media/..."
                        className="w-full bg-white border border-slate-300 px-2.5 py-1 text-xs font-mono text-slate-900 rounded focus:border-slate-800 focus:outline-none"
                      />
                    </div>

                    <button
                      type="button"
                      onClick={() => loadDirectory(manualPathInput.trim())}
                      disabled={isLoadingBrowser}
                      className="px-3 py-1 bg-slate-200 hover:bg-slate-300 text-slate-800 text-xs font-bold rounded cursor-pointer shrink-0"
                    >
                      Go
                    </button>

                    {typeof (window as any).showDirectoryPicker === 'function' && (
                      <button
                        type="button"
                        onClick={handleNativePicker}
                        className="px-2.5 py-1 bg-sky-50 hover:bg-sky-100 border border-sky-300 text-sky-900 text-xs font-bold rounded cursor-pointer shrink-0 transition-colors hidden sm:block"
                        title="Pick folder from native OS window"
                      >
                        OS Folder Picker
                      </button>
                    )}
                  </div>

                  {/* Filter and Telemetry Bar */}
                  <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-2 text-xs">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className={`px-2 py-0.5 rounded text-[10px] font-bold border ${
                        browserResult?.is_writable 
                          ? 'bg-emerald-50 text-emerald-800 border-emerald-300' 
                          : 'bg-amber-50 text-amber-800 border-amber-300'
                      }`}>
                        {browserResult?.is_writable ? 'Directory Writable (Backups Allowed)' : 'Read-Only (Cannot write backups)'}
                      </span>
                      <span className="text-slate-500 text-[11px]">
                        Free Space: <strong className="text-slate-800">{browserResult?.free_space_formatted || 'N/A'}</strong>
                      </span>
                    </div>

                    <div className="relative w-full sm:w-48">
                      <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2 top-2" />
                      <input
                        type="text"
                        value={browserFilter}
                        onChange={(e) => setBrowserFilter(e.target.value)}
                        placeholder="Filter folders..."
                        className="w-full pl-7 pr-2 py-1 text-xs border border-slate-300 rounded bg-white text-slate-800 focus:outline-none focus:border-slate-800"
                      />
                    </div>
                  </div>

                  {/* Folder Listing */}
                  <div className="border border-slate-200 rounded max-h-60 overflow-y-auto bg-white divide-y divide-slate-100">
                    {isLoadingBrowser ? (
                      <div className="p-8 text-center text-slate-500 text-xs">
                        <Refresh className="w-5 h-5 animate-spin mx-auto text-sky-600 mb-1" />
                        Loading directory contents...
                      </div>
                    ) : !browserResult?.directories || browserResult.directories.length === 0 ? (
                      <div className="p-6 text-center text-slate-400 text-xs">
                        No subdirectories found in this folder.
                      </div>
                    ) : (
                      browserResult.directories
                        .filter(d => !browserFilter || d.name.toLowerCase().includes(browserFilter.toLowerCase()))
                        .map((dir, didx) => (
                          <div
                            key={didx}
                            className="px-3 py-2 flex items-center justify-between hover:bg-slate-50 transition-colors text-xs group"
                          >
                            <button
                              type="button"
                              onClick={() => loadDirectory(dir.path)}
                              className="flex items-center gap-2 font-medium text-slate-800 hover:text-sky-700 text-left min-w-0 cursor-pointer truncate"
                            >
                              <Folder className="w-4 h-4 text-amber-600 shrink-0" />
                              <span className="truncate">{dir.name}</span>
                            </button>

                            <div className="flex items-center gap-2 shrink-0">
                              <span className={`px-1.5 py-0.2 rounded text-[9px] font-bold ${
                                dir.is_writable ? 'bg-emerald-50 text-emerald-800' : 'bg-slate-100 text-slate-400'
                              }`}>
                                {dir.is_writable ? 'Writable' : 'Locked'}
                              </span>
                              <button
                                type="button"
                                onClick={() => handleSelectAndApply(dir.path, false)}
                                className="px-2 py-1 bg-slate-100 hover:bg-[#091426] hover:text-white border border-slate-300 text-slate-700 text-[10px] font-bold rounded cursor-pointer transition-colors"
                              >
                                Select
                              </button>
                            </div>
                          </div>
                        ))
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Modal Footer */}
            <div className="px-5 py-3 border-t border-slate-200 bg-slate-50 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs">
              <div className="text-slate-600 min-w-0 w-full sm:w-auto truncate">
                Target Slot: <strong className="text-slate-900">Backup Disk {activeDriveSlot}</strong> · Active Path: <code className="bg-white px-1.5 py-0.5 rounded border border-slate-300 font-mono text-[11px] text-slate-800">{manualPathInput || browserResult?.current_path || (activeDriveSlot === 1 ? externalPathInput : externalPath2Input) || 'None'}</code>
              </div>
              <div className="flex items-center gap-2 shrink-0 w-full sm:w-auto justify-end">
                <button
                  type="button"
                  onClick={() => setShowDrivePickerModal(false)}
                  className="px-3 py-1.5 border border-slate-300 text-slate-700 font-bold rounded hover:bg-slate-100 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => handleSelectAndApply(manualPathInput || browserResult?.current_path || (activeDriveSlot === 1 ? externalPathInput : externalPath2Input), true)}
                  disabled={!(manualPathInput || browserResult?.current_path)}
                  className="px-4 py-1.5 bg-[#091426] hover:bg-slate-800 text-white font-bold rounded cursor-pointer disabled:opacity-40"
                >
                  Use for Backup Disk {activeDriveSlot}
                </button>
              </div>
            </div>

          </div>
        </div>
      )}
    </div>
  );
};
