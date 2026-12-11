import React, { useState, useEffect } from 'react';
import { searchHardware, searchHospitals, createBusiness, getBusinesses, getBusinessSummary, updateBusiness, deleteBusiness, deleteBusinessContract, getBusinessById, getHardwareById, getBusinessPicOptions, createBusinessContract, updateBusinessContract, getBusinessContracts, getBusinessContractSummary, getBusinessContract, updateBusinessContractStatus, type BusinessContractInput, type BusinessContractRecord, type BusinessContractSummary } from '../../api/business.api';
import { getAllUsers } from '../../api/superadmin.api';
import api from '../../api/client';
import { toast as hotToast } from 'react-hot-toast';
import {
  PlusIcon,
  PencilIcon,
  TrashBinIcon,
  EyeIcon,
  DollarLineIcon,
  UserCircleIcon,
  GroupIcon,
  EnvelopeIcon,
  BoxCubeIcon,
  CalenderIcon,
  TimeIcon,
  BoxIconLine,
  CheckCircleIcon,
  TaskIcon,
} from '../../icons';
import { FiCheckCircle, FiXCircle, FiDownload } from 'react-icons/fi';
import ExcelJS from 'exceljs';
import { motion, AnimatePresence } from 'framer-motion';
import Pagination from '../../components/common/Pagination';
import StickyTableFooter from "../../components/common/StickyTableFooter";
import ComponentCard from '../../components/common/ComponentCard';
import { normalizeBusinessContractName } from '../../utils/businessContract';
import {
  getBusinessAuditUserDisplay,
  normalizeBusinessAuditUser,
  type BusinessAuditUser,
} from '../../utils/businessAudit';

type ITUserOption = { id: number; name: string; phone?: string | null };
type PaymentInstallmentDraft = { amount: number | ''; amountDisplay: string; paymentDate: string };
type BusinessSortField = 'totalPrice' | 'totalDebt' | 'quantity';
type SortDirection = 'asc' | 'desc';
type ContractAllocationDraft = { draftId: string; businessProjectId?: number; hospitalSearch: string; hospitalId: number | ''; hardwareId: number | ''; quantity: number | ''; unitPrice: number | ''; unitPriceNet: number | ''; commission: number | ''; picUserId: number | ''; hasWarranty: boolean; warrantyStartDate: string; warrantyEndDate: string };
let contractAllocationDraftCounter = 0;
const emptyContractAllocation = (): ContractAllocationDraft => ({ draftId: `contract-allocation-${++contractAllocationDraftCounter}`, hospitalSearch: '', hospitalId: '', hardwareId: '', quantity: '', unitPrice: '', unitPriceNet: '', commission: '', picUserId: '', hasWarranty: false, warrantyStartDate: '', warrantyEndDate: '' });

import { useAuth } from '../../contexts/AuthContext';

const BusinessPage: React.FC = () => {
  // ✅ Use AuthContext hook - Performance optimized với useMemo, reactive với token changes
  const { roles, isAdmin, isSuperAdmin, availableTeams: authAvailableTeams } = useAuth();

  // Read stored user dl (may contain team information)
  const storedUserRaw = localStorage.getItem('user') || sessionStorage.getItem('user');
  let storedUser: Record<string, any> | null = null;
  try {
    storedUser = storedUserRaw ? JSON.parse(storedUserRaw) : null;
  } catch {
    storedUser = null;
  }
  const userTeam = storedUser && storedUser.team ? String(storedUser.team).toUpperCase() : null;
  const storedAvailableTeams = Array.isArray(storedUser?.availableTeams)
    ? storedUser.availableTeams
    : [];
  const storedTeamRoles = storedUser?.teamRoles && typeof storedUser.teamRoles === 'object'
    ? Object.keys(storedUser.teamRoles)
    : [];
  const hasSalesTeam = [
    userTeam,
    ...storedAvailableTeams,
    ...storedTeamRoles,
    ...(Array.isArray(authAvailableTeams) ? authAvailableTeams : []),
  ].some((team) => String(team ?? '').toUpperCase() === 'SALES');
  // Page access: allow if ADMIN/SUPERADMIN or we have a logged-in user (teams can view). This keeps viewing broadly available in admin area.
  const pageAllowed = isAdmin || isSuperAdmin || Boolean(storedUser);
  // Manage rights: SUPERADMIN or any account belonging to the SALES team.
  // Multi-team accounts may have another primary team (e.g. DEPLOYMENT), so
  // checking only user.team would incorrectly hide business actions.
  const canManage = isSuperAdmin || hasSalesTeam;

  const [hardwareOptions, setHardwareOptions] = useState<Array<{ id: number; label: string; subLabel?: string }>>([]);
  const [hospitalOptions, setHospitalOptions] = useState<Array<{ id: number; label: string }>>([]);
  const [selectedHardwareId, setSelectedHardwareId] = useState<number | null>(null);
  const [selectedHardwarePrice, setSelectedHardwarePrice] = useState<number | null>(null);
  const [unitPrice, setUnitPrice] = useState<number | ''>('');
  const [unitPriceNet, setUnitPriceNet] = useState<number | ''>('');
  const [selectedHospitalId, setSelectedHospitalId] = useState<number | null>(null);
  const [selectedHospitalPhone, setSelectedHospitalPhone] = useState<string | null>(null);
  const [businessPicOptionsState, setBusinessPicOptionsState] = useState<Array<{ id: number; label: string; subLabel?: string; phone?: string | null }>>([]);
  const [selectedPicId, setSelectedPicId] = useState<number | null>(null);
  const [picDropdownOpen, setPicDropdownOpen] = useState<boolean>(false);
  const [picSearchInput, setPicSearchInput] = useState<string>('');
  const [hospitalDropdownOpen, setHospitalDropdownOpen] = useState<boolean>(false);
  const [hospitalSearchInput, setHospitalSearchInput] = useState<string>('');
  // commission is the user-facing input (entered as amount in VND)
  const [commission, setCommission] = useState<number | ''>('');
  const [commissionDisplay, setCommissionDisplay] = useState<string>('');
  const [quantity, setQuantity] = useState<number | ''>(0);
  const [totalContractValue, setTotalContractValue] = useState<number | ''>('');
  const [name, setName] = useState<string>('');
  const [statusValue, setStatusValue] = useState<string>('CARING');
  const [startDateValue, setStartDateValue] = useState<string>('');
  const [completionDateValue, setCompletionDateValue] = useState<string>('');
  const [warrantyEnabled, setWarrantyEnabled] = useState<boolean>(false);
  const [warrantyStartDateValue, setWarrantyStartDateValue] = useState<string>('');
  const [warrantyEndDateValue, setWarrantyEndDateValue] = useState<string>('');
  const [warrantyDuration, setWarrantyDuration] = useState<string>('');
  const [isWarrantyEndDateManuallyEdited, setIsWarrantyEndDateManuallyEdited] = useState(false);
  const [originalStatus, setOriginalStatus] = useState<string>('CARING');
  const [statusConfirmOpen, setStatusConfirmOpen] = useState(false);
  const [pendingSubmit, setPendingSubmit] = useState<{ payload: Record<string, unknown>; isUpdate: boolean; successMessage?: string } | null>(null);
  const [confirmCreateOpen, setConfirmCreateOpen] = useState(false);
  const [pendingCreateSubmit, setPendingCreateSubmit] = useState<{ payload: Record<string, unknown>; isUpdate: boolean; successMessage?: string } | null>(null);
  const [hospitalNameForConfirm, setHospitalNameForConfirm] = useState<string>("");
  const [pendingDelete, setPendingDelete] = useState<{ id: number; contract?: BusinessContractRecord } | null>(null);
  const [bankName, setBankName] = useState<string>('');
  const [bankContactPerson, setBankContactPerson] = useState<string>('');
  const [paymentStatusValue, setPaymentStatusValue] = useState<'CHUA_THANH_TOAN' | 'DA_THANH_TOAN' | 'THANH_TOAN_HET'>('CHUA_THANH_TOAN');
  const [paidAmount, setPaidAmount] = useState<number | ''>('');
  const [paidAmountDisplay, setPaidAmountDisplay] = useState<string>('');
  const [paymentDateValue, setPaymentDateValue] = useState<string>('');
  const [paymentInstallments, setPaymentInstallments] = useState<PaymentInstallmentDraft[]>([]);
  const [exporting, setExporting] = useState(false);
  const [notes, setNotes] = useState<string>('');
  const [attachments, setAttachments] = useState<Array<{ url: string; fileName: string }>>([]);
  const [uploadingFile, setUploadingFile] = useState<boolean>(false);
  const [lastEdited, setLastEdited] = useState<'total' | 'price' | null>(null);
  type BusinessItem = {
    id: number;
    name?: string;
    hospital?: { id?: number; label?: string } | null;
    hospitalPhone?: string | null;
    hardware?: { label?: string } | null;
    picUser?: { id?: number; label?: string; subLabel?: string } | null;
    quantity?: number | null;
    unitPrice?: number | null;
    unitPriceNet?: number | null;
    totalPrice?: number | null;
    commission?: number | null;
    status?: string | null;
    startDate?: string | null;
    completionDate?: string | null;
    warrantyStartDate?: string | null;
    warrantyEndDate?: string | null;
    createdAt?: string | null;
    updatedAt?: string | null;
    createdBy?: BusinessAuditUser | null;
    updatedBy?: BusinessAuditUser | null;
    bankName?: string | null;
    bankContactPerson?: string | null;
    notes?: string | null;
    attachments?: Array<{ url: string; fileName: string }>;
    implementationCompleted?: boolean | null;
    deliveryStatus?: 'CHUA_GIAO' | 'DA_GIAO' | null;
    deliveryDates?: string[];
    deliveries?: Array<{
      id: number;
      deliveryDate: string;
      allocations: Array<{ poCode: string; quantity: number; serialNumbers: string[] }>;
    }>;
    paymentStatus?: string | null;
    paidAmount?: number | null;
    paymentDate?: string | null;
    paymentInstallments?: Array<{ id?: number; installmentNumber: number; amount: number; paymentDate: string }>;
  };

  function formatDateShort(value?: string | null) {
    if (!value) return '—';
    try {
      const d = new Date(value);
      const dd = d.getDate();
      const mm = d.getMonth() + 1;
      const yyyy = d.getFullYear();
      return `${dd.toString().padStart(2, '0')}/${mm.toString().padStart(2, '0')}/${yyyy}`;
    } catch {
      return '—';
    }
  }

  function formatPaymentDateTime(value?: string | null) {
    if (!value) return '—';
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return '—';
    return date.toLocaleString('vi-VN', {
      day: '2-digit', month: '2-digit', year: 'numeric',
      hour: '2-digit', minute: '2-digit',
    });
  }

  function renderAuditUser(user?: BusinessAuditUser | null) {
    const { primary, secondary } = getBusinessAuditUserDisplay(user);
    return (
      <div>
        <div className="font-medium text-gray-900">{primary}</div>
        {secondary && <div className="mt-0.5 text-sm text-gray-500">{secondary}</div>}
      </div>
    );
  }
  function formatBusinessId(id?: number | null) {
    if (id == null) return '—';
    // Prefix 'HD' and pad to 2 digits (HD01, HD02, ...)
    const n = Number(id);
    if (Number.isNaN(n)) return String(id);
    return `HD${String(n).padStart(2, '0')}`;
  }

  function formatFilterDateLabel(value?: string | null) {
    if (!value) return '—';
    if (value.includes('T')) {
      const d = new Date(value);
      if (!Number.isNaN(d.getTime())) return d.toLocaleDateString('vi-VN');
    }
    const parts = value.split('-');
    if (parts.length === 3) return `${parts[2]}/${parts[1]}/${parts[0]}`;
    return value;
  }

  function parseDateForFilter(value?: string | null, isEnd = false) {
    if (!value || value.trim() === '') return null;
    const base = value.includes('T') ? new Date(value) : new Date(`${value}T00:00:00`);
    if (Number.isNaN(base.getTime())) return null;
    if (isEnd) {
      base.setHours(23, 59, 59, 999);
    } else {
      base.setHours(0, 0, 0, 0);
    }
    return base;
  }

  function applyLocalDateFilter(source: BusinessItem[]): BusinessItem[] {
    const fromDate = parseDateForFilter(filterStartFrom, false);
    const toDate = parseDateForFilter(filterStartTo, true);
    if (!fromDate && !toDate) return source;
    return source.filter((item) => {
      const candidateRaw = item.startDate ?? item.createdAt ?? null;
      if (!candidateRaw) return false;
      const candidate = new Date(candidateRaw);
      if (Number.isNaN(candidate.getTime())) return false;
      if (fromDate && candidate < fromDate) return false;
      if (toDate && candidate > toDate) return false;
      return true;
    });
  }

  // Ensure items with status 'CARING' (Đang chăm sóc) are shown first.
  // Secondary sort: newer startDate first. Non-dates are treated as 0.
  function sortBusinessItems(list: BusinessItem[], preserveServerOrder = false) {
    if (preserveServerOrder) return list.slice();
    return list.slice().sort((a, b) => {
      const aCare = (a.status ?? '').toString().toUpperCase() === 'CARING';
      const bCare = (b.status ?? '').toString().toUpperCase() === 'CARING';
      if (aCare && !bCare) return -1;
      if (!aCare && bCare) return 1;
      const aTime = a.startDate ? new Date(a.startDate).getTime() : 0;
      const bTime = b.startDate ? new Date(b.startDate).getTime() : 0;
      return bTime - aTime;
    });
  }

  // Small Info helper (styled like Hospitals page) -------------------------------------------------
  function Info({ label, value, icon }: { label: string; value?: React.ReactNode; icon?: React.ReactNode }) {
    return (
      <div className="flex items-start gap-4">
        <div className="min-w-[150px] flex items-center gap-3">
          {icon && <span className="text-gray-500 text-lg">{icon}</span>}
          <span className="font-semibold text-gray-900">{label}:</span>
        </div>
        <div className="flex-1 text-gray-700 break-words">{value ?? '—'}</div>
      </div>
    );
  }

  // Detail Field Component for CRM-style view (hides empty fields)
  function DetailField({ label, value }: { label: string; value?: React.ReactNode | string | null }) {
    if (!value || value === '—' || (typeof value === 'string' && value.trim() === '')) {
      return null; // Hide empty fields
    }
    return (
      <div>
        <div className="text-xs font-medium text-gray-500 mb-1.5">{label}</div>
        <div className="text-sm text-gray-900">{typeof value === 'string' ? value : value}</div>
      </div>
    );
  }

  const [items, setItems] = useState<BusinessItem[]>([]);
  const [totals, setTotals] = useState({ quantity: 0, totalPrice: 0, totalDebt: 0 });
  const [hoveredId, setHoveredId] = useState<number | null>(null);
  const [currentPage, setCurrentPage] = useState<number>(0);
  const [itemsPerPage, setItemsPerPage] = useState<number>(10);
  const [totalPages, setTotalPages] = useState<number>(1);
  const [totalItems, setTotalItems] = useState<number>(0);
  const [sortField, setSortField] = useState<BusinessSortField | null>(null);
  const [sortDirection, setSortDirection] = useState<SortDirection>('asc');
  const [filterStartFrom, setFilterStartFrom] = useState<string>('');
  const [filterStartTo, setFilterStartTo] = useState<string>('');
  const [filterStatus, setFilterStatus] = useState<string>('ALL');
  const [filterSearch, setFilterSearch] = useState<string>('');
  const [filterPaymentStatus, setFilterPaymentStatus] = useState<string>('ALL');
  const [editingId, setEditingId] = useState<number | null>(null);
  const [viewItem, setViewItem] = useState<BusinessItem | null>(null);
  const [showModal, setShowModal] = useState(false);
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState<number | null>(null);
  const [toast, setToast] = useState<{ message: string; type?: 'success' | 'error' } | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const picDropdownRef = React.useRef<HTMLDivElement | null>(null);
  const filteredBusinessPicOptions = React.useMemo(() => {
    const q = picSearchInput.trim().toLowerCase();
    if (!q) return businessPicOptionsState;
    return businessPicOptionsState.filter((opt) => opt.label.toLowerCase().includes(q) || (opt.subLabel ?? '').toLowerCase().includes(q));
  }, [businessPicOptionsState, picSearchInput]);
  const selectedPicOption = React.useMemo(() => {
    if (selectedPicId == null) return null;
    return businessPicOptionsState.find((opt) => opt.id === selectedPicId) ?? null;
  }, [selectedPicId, businessPicOptionsState]);
  const searchFilterTimeoutRef = React.useRef<number | null>(null);
  const [dateFilterOpen, setDateFilterOpen] = useState<boolean>(false);
  const [pendingFilterStart, setPendingFilterStart] = useState<string>('');
  const [pendingFilterEnd, setPendingFilterEnd] = useState<string>('');
  const dateFilterRef = React.useRef<HTMLDivElement | null>(null);
  const hospitalPhoneCacheRef = React.useRef<Map<number, string | null>>(new Map());
  const reloadTimeoutRef = React.useRef<number | null>(null);
  const initialSearchAppliedRef = React.useRef(false);
  const initialStatusAppliedRef = React.useRef(false);
  const initialDateAppliedRef = React.useRef(false);
  const initialPicAppliedRef = React.useRef(false);
  const [filterPicId, setFilterPicId] = useState<number | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [contractView, setContractView] = useState(false);
  const [contractRows, setContractRows] = useState<BusinessContractRecord[]>([]);
  const [contractSummary, setContractSummary] = useState<BusinessContractSummary>({ totalPrice: 0, totalDebt: 0, totalQuantity: 0 });
  const [contractSortField, setContractSortField] = useState<'totalPrice' | 'totalDebt' | 'totalQuantity' | null>(null);
  const [contractSortDirection, setContractSortDirection] = useState<SortDirection>('desc');
  const [contractPage, setContractPage] = useState(0);
  const [contractItemsPerPage, setContractItemsPerPage] = useState(10);
  const [contractPages, setContractPages] = useState(1);
  const [contractTotalItems, setContractTotalItems] = useState(0);
  const [contractModalOpen, setContractModalOpen] = useState(false);
  const [contractSaving, setContractSaving] = useState(false);
  const [contractEditingId, setContractEditingId] = useState<number | null>(null);
  const [contractEditStatus, setContractEditStatus] = useState('CARING');
  const [contractDetails, setContractDetails] = useState<BusinessContractRecord | null>(null);
  const [contractLoading, setContractLoading] = useState(false);
  const [contractCode, setContractCode] = useState('');
  const [signingPartyType, setSigningPartyType] = useState<'HOSPITAL' | 'SPONSOR'>('HOSPITAL');
  const [additionalAllocations, setAdditionalAllocations] = useState<ContractAllocationDraft[]>([]);
  const [additionalHospitalOptions, setAdditionalHospitalOptions] = useState<Record<string, Array<{ id: number; label: string }>>>({});
  const [contractPartyType, setContractPartyType] = useState<'HOSPITAL' | 'SPONSOR'>('HOSPITAL');
  const [contractSponsorName, setContractSponsorName] = useState('');
  const [contractSignerContact, setContractSignerContact] = useState('');
  const [contractSignerHospitalId, setContractSignerHospitalId] = useState<number | ''>('');
  const [contractAllocations, setContractAllocations] = useState<ContractAllocationDraft[]>([emptyContractAllocation()]);
  const [contractHospitalOptions, setContractHospitalOptions] = useState<Record<string, Array<{ id: number; label: string }>>>({});
  const [contractHospitalDropdownOpen, setContractHospitalDropdownOpen] = useState<Record<string, boolean>>({});
  const [contractPicUserId, setContractPicUserId] = useState<number | ''>('');
  const [contractTotalPrice, setContractTotalPrice] = useState<number | ''>('');
  const [contractStartDate, setContractStartDate] = useState('');
  const [contractCompletionDate, setContractCompletionDate] = useState('');
  const [contractDeadline, setContractDeadline] = useState('');
  const [contractNotes, setContractNotes] = useState('');
  const [contractAttachmentUrls, setContractAttachmentUrls] = useState<string[]>([]);
  const [contractPaymentStatus, setContractPaymentStatus] = useState<'CHUA_THANH_TOAN' | 'DA_THANH_TOAN' | 'THANH_TOAN_HET'>('CHUA_THANH_TOAN');
  const [contractPayments, setContractPayments] = useState<PaymentInstallmentDraft[]>([]);
  const pendingStartInputRef = React.useRef<HTMLInputElement | null>(null);
  const pendingEndInputRef = React.useRef<HTMLInputElement | null>(null);
  React.useEffect(() => {
    if (!dateFilterOpen) return;
    const handleOutside = (event: MouseEvent) => {
      if (dateFilterRef.current && !dateFilterRef.current.contains(event.target as Node)) {
        setDateFilterOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [dateFilterOpen]);


  async function fetchHardwareOptions(q: string) {
    try {
      const list = await searchHardware(q);
      setHardwareOptions(list || []);
    } catch (e) {
      console.error(e);
    }
  }

  function normalizeDateForStart(value?: string | null) {
    if (!value || value.trim() === '') return undefined;
    if (value.length === 10) return `${value}T00:00:00`;
    if (value.length === 16) return `${value}:00`;
    if (value.length >= 19) return value.substring(0, 19);
    return value;
  }

  function normalizeDateForEnd(value?: string | null) {
    if (!value || value.trim() === '') return undefined;
    if (value.length === 10) return `${value}T23:59:59`;
    if (value.length === 16) return `${value}:59`;
    if (value.length >= 19) return value.substring(0, 19);
    return value;
  }

  async function fetchHospitalOptions(q: string) {
    try {
      const list = await searchHospitals(q);
      setHospitalOptions(list || []);
    } catch (e) {
      console.error(e);
    }
  }

  async function searchAdditionalAllocationHospitals(draftId: string, query: string) {
    setAdditionalAllocations((rows) => rows.map((row) => row.draftId === draftId
      ? { ...row, hospitalSearch: query, hospitalId: '' }
      : row));

    const trimmedQuery = query.trim();
    if (trimmedQuery.length < 2) {
      setAdditionalHospitalOptions((options) => ({ ...options, [draftId]: [] }));
      return;
    }

    try {
      const hospitals = await searchHospitals(trimmedQuery);
      setAdditionalHospitalOptions((options) => ({ ...options, [draftId]: hospitals || [] }));
    } catch (error) {
      console.error(error);
      setAdditionalHospitalOptions((options) => ({ ...options, [draftId]: [] }));
    }
  }

  function selectAdditionalAllocationHospital(draftId: string, hospital: { id: number; label: string }) {
    setAdditionalAllocations((rows) => rows.map((row) => row.draftId === draftId
      ? { ...row, hospitalId: hospital.id, hospitalSearch: hospital.label }
      : row));
    setAdditionalHospitalOptions((options) => ({ ...options, [draftId]: [] }));
  }

  async function searchContractAllocationHospitals(draftId: string, query: string) {
    setContractAllocations((rows) => rows.map((row) => row.draftId === draftId
      ? { ...row, hospitalSearch: query, hospitalId: '' }
      : row));
    setContractHospitalDropdownOpen((open) => ({ ...open, [draftId]: true }));
    if (query.trim().length < 2) {
      setContractHospitalOptions((options) => ({ ...options, [draftId]: [] }));
      return;
    }
    try {
      const hospitals = await searchHospitals(query.trim());
      setContractHospitalOptions((options) => ({ ...options, [draftId]: hospitals || [] }));
    } catch (error) {
      console.error(error);
      setContractHospitalOptions((options) => ({ ...options, [draftId]: [] }));
    }
  }

  function selectContractAllocationHospital(draftId: string, hospital: { id: number; label: string }) {
    setContractAllocations((rows) => rows.map((row) => row.draftId === draftId
      ? { ...row, hospitalId: hospital.id, hospitalSearch: hospital.label }
      : row));
    setContractHospitalDropdownOpen((open) => ({ ...open, [draftId]: false }));
    setContractHospitalOptions((options) => ({ ...options, [draftId]: [] }));
  }

  async function loadList(page = currentPage, size = itemsPerPage) {
    try {
      const effectivePage = page;
      const effectiveSize = size;
      const params: Record<string, unknown> = { page: effectivePage, size: effectiveSize };
      if (sortField) {
        params.sortBy = sortField;
        params.sortDir = sortDirection;
      }
      const startFromParam = normalizeDateForStart(filterStartFrom);
      const startToParam = normalizeDateForEnd(filterStartTo);
      if (startFromParam) params.startDateFrom = startFromParam;
      if (startToParam) params.startDateTo = startToParam;
      const trimmedSearch = filterSearch.trim();
      if (trimmedSearch) params.search = trimmedSearch;
      if (filterStatus && filterStatus !== 'ALL') params.status = filterStatus;
      if (filterPaymentStatus && filterPaymentStatus !== 'ALL') params.paymentStatus = filterPaymentStatus;
      if (filterPicId) params.picUserId = filterPicId;
      console.debug('[Business] loadList params', params);
      const [res, summary] = await Promise.all([
        getBusinesses(params),
        getBusinessSummary(params).catch((error) => {
          console.error('[Business] Failed to load filtered summary', error);
          return null;
        }),
      ]);
      const content = Array.isArray(res?.content) ? res.content : (Array.isArray(res) ? res : []);
      // ensure numeric fields are numbers
      const normalized = (content as Array<Record<string, unknown>>).map((c) => {
        const unit = c['unitPrice'] ?? c['unit_price'];
        const total = c['totalPrice'] ?? c['total_price'];
        const comm = c['commission'];
        const qty = c['quantity'] ?? c['qty'] ?? c['amount'];
        // accept multiple possible keys for start/completion
        const start = (c['startDate'] ?? c['start_date'] ?? c['start'] ?? c['startDateTime']) as string | undefined | null;
        const completion = (c['completionDate'] ?? c['finishDate'] ?? c['completion_date'] ?? c['finish_date'] ?? c['finishDate']) as string | undefined | null;
        const warrantyStart = (c['warrantyStartDate'] ?? c['warranty_start_date']) as string | undefined | null;
        const warrantyEnd = (c['warrantyEndDate'] ?? c['warranty_end_date']) as string | undefined | null;
        const created = (c['createdAt'] ?? c['created_at']) as string | undefined | null;
        const updated = (c['updatedAt'] ?? c['updated_at']) as string | undefined | null;
        const createdBy = normalizeBusinessAuditUser(c['createdBy'] ?? c['created_by']);
        const updatedBy = normalizeBusinessAuditUser(c['updatedBy'] ?? c['updated_by']);
        const picRaw = c['picUser'] ?? c['pic_user'] ?? null;
        let picUser: BusinessItem['picUser'] = null;
        if (picRaw && typeof picRaw === 'object') {
          const pr = picRaw as Record<string, unknown>;
          const pid = pr['id'];
          const plabel = pr['label'] ?? pr['name'];
          const psub = pr['subLabel'] ?? pr['sub_label'] ?? pr['email'];
          picUser = {
            id: pid != null ? Number(pid) : undefined,
            label: plabel != null ? String(plabel) : undefined,
            subLabel: psub != null ? String(psub) : undefined,
          };
        }
        return {
          ...c,
          unitPrice: unit != null ? Number(String(unit)) : null,
          unitPriceNet: c['unitPriceNet'] != null ? Number(String(c['unitPriceNet'])) : null,
          totalPrice: total != null ? Number(String(total)) : null,
          commission: comm != null ? Number(String(comm)) : null,
          quantity: qty != null ? Number(String(qty)) : null,
          startDate: start ?? null,
          completionDate: completion ?? null,
          warrantyStartDate: warrantyStart ?? null,
          warrantyEndDate: warrantyEnd ?? null,
          createdAt: created ?? null,
          updatedAt: updated ?? null,
          createdBy,
          updatedBy,
          picUser,
          bankName: c['bankName'] ?? c['bank_name'] ?? null,
          bankContactPerson: c['bankContactPerson'] ?? c['bank_contact_person'] ?? null,
          notes: c['notes'] ?? null,
          attachments: Array.isArray(c['attachments']) ? c['attachments'] : [],
          implementationCompleted: Boolean(c['implementationCompleted']),
          deliveryStatus: (c['deliveryStatus'] ?? c['delivery_status'] ?? 'CHUA_GIAO') as BusinessItem['deliveryStatus'],
          deliveryDates: Array.isArray(c['deliveryDates']) ? c['deliveryDates'] as string[] : [],
          deliveries: Array.isArray(c['deliveries']) ? c['deliveries'] as BusinessItem['deliveries'] : [],
          paymentStatus: (c['paymentStatus'] ?? c['payment_status'] ?? null) as string | null,
          paidAmount: c['paidAmount'] != null ? Number(String(c['paidAmount'])) : null,
          paymentDate: (c['paymentDate'] ?? c['payment_date'] ?? null) as string | null,
          paymentInstallments: Array.isArray(c['paymentInstallments'])
            ? (c['paymentInstallments'] as Array<Record<string, unknown>>).map((payment, index) => ({
                id: payment['id'] != null ? Number(payment['id']) : undefined,
                installmentNumber: Number(payment['installmentNumber'] ?? index + 1),
                amount: Number(payment['amount'] ?? 0),
                paymentDate: String(payment['paymentDate'] ?? ''),
              }))
            : [],
        } as BusinessItem;
      });
      const locallyFiltered = applyLocalDateFilter(normalized);
      const filteredByPic = filterPicId
        ? locallyFiltered.filter((item) => {
          const rawId = item.picUser?.id;
          const numericId = rawId != null ? Number(rawId) : null;
          return numericId != null && Number.isFinite(numericId) && numericId === filterPicId;
        })
        : locallyFiltered;
      const finalList = sortBusinessItems(filteredByPic, sortField !== null);
      setItems(finalList);
      const pageTotals = finalList.reduce(
        (acc, item) => {
          acc.quantity += item.quantity ?? 0;
          acc.totalPrice += item.totalPrice ?? 0;
          const debt = (item.totalPrice ?? 0) - (typeof item.paidAmount === 'number' ? item.paidAmount : 0);
          acc.totalDebt += debt > 0 ? debt : 0;
          return acc;
        },
        { quantity: 0, totalPrice: 0, totalDebt: 0 },
      );
      setTotals(summary
        ? {
            quantity: Number(summary.quantity) || 0,
            totalPrice: Number(summary.totalPrice) || 0,
            totalDebt: Number(summary.totalDebt) || 0,
          }
        : pageTotals);
      // fetch phone numbers for each unique hospital in the list (best-effort, cache results)
      try {
        const cache = hospitalPhoneCacheRef.current;
        const hospitalIds = (normalized as BusinessItem[])
          .map((it) => {
            const id = it.hospital?.id;
            if (id == null) return null;
            const numericId = Number(id);
            return Number.isFinite(numericId) ? numericId : null;
          })
          .filter((id): id is number => id != null);

        const uniqueIds = Array.from(new Set(hospitalIds));
        const idsToFetch = uniqueIds.filter((id) => !cache.has(id));

        if (idsToFetch.length) {
          await Promise.all(
            idsToFetch.map(async (hid) => {
              try {
                const r = await api.get(`/api/v1/auth/hospitals/${hid}`);
                const d = r.data || {};
                const phone = d.contactNumber || d.contact_number || d.contactPhone || d.contact_phone || null;
                cache.set(hid, phone ?? null);
              } catch {
                cache.set(hid, null);
              }
            }),
          );
        }

        const withPhones = (normalized as BusinessItem[]).map((it) => {
          const hidRaw = it.hospital?.id;
          const hid = hidRaw != null ? Number(hidRaw) : null;
          const phone = hid != null && Number.isFinite(hid) ? cache.get(hid) ?? null : null;
          return { ...it, hospitalPhone: phone };
        });

        const withPhonesFiltered = applyLocalDateFilter(withPhones);
        const withPhonesPicFiltered = filterPicId
          ? withPhonesFiltered.filter((item) => {
            const rawId = item.picUser?.id;
            const numericId = rawId != null ? Number(rawId) : null;
            return numericId != null && Number.isFinite(numericId) && numericId === filterPicId;
          })
          : withPhonesFiltered;
        const finalWithPhones = sortBusinessItems(withPhonesPicFiltered, sortField !== null);
        setItems(finalWithPhones);
      } catch (e) {
        // ignore phone enrichment failures
        // console.warn('Failed to enrich hospitals with phone', e);
      }
      const pageMetadata = res?.page && typeof res.page === 'object' ? res.page : null;
      const responseTotal = Number(res?.totalElements ?? pageMetadata?.totalElements);
      const responsePages = Number(res?.totalPages ?? pageMetadata?.totalPages);
      const responseNumber = Number(res?.number ?? pageMetadata?.number);
      const responseSize = Number(res?.size ?? pageMetadata?.size);
      const fallbackTotal = Array.isArray(res) ? res.length : content.length;

      setTotalItems(Number.isFinite(responseTotal) ? responseTotal : fallbackTotal);
      setTotalPages(Number.isFinite(responsePages) && responsePages > 0 ? responsePages : 1);
      setCurrentPage(Number.isFinite(responseNumber) && responseNumber >= 0 ? responseNumber : page);

      // The API may enforce a lower server-side page-size limit. Keep the UI,
      // row numbering and subsequent requests aligned with the actual response.
      if (Number.isFinite(responseSize) && responseSize > 0 && responseSize !== size) {
        setItemsPerPage(responseSize);
      }
    } catch (e) {
      console.error(e);
    }
  }

  // helper: current datetime in `YYYY-MM-DDTHH:mm` for <input type="datetime-local">
  function nowDateTimeLocal() {
    const d = new Date();
    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    const hh = String(d.getHours()).padStart(2, '0');
    const min = String(d.getMinutes()).padStart(2, '0');
    return `${yyyy}-${mm}-${dd}T${hh}:${min}`;
  }

  // helper: convert a YYYY-MM-DDTHH:mm (16 chars) to backend form with :00 seconds when needed
  function toLocalDateTimeStr(v?: string | null) {
    return v ? (v.length === 16 ? `${v}:00` : v) : undefined;
  }

  const contractAllocationQuantity = contractAllocations.reduce((sum, row) => sum + (Number(row.quantity) || 0), 0);
  const contractAverageUnitPrice = contractAllocationQuantity > 0 && contractTotalPrice !== ''
    ? Math.round((Number(contractTotalPrice) / contractAllocationQuantity) * 100) / 100
    : 0;
  const contractAllocationValues = (() => {
    const totalDriven = contractPartyType === 'SPONSOR' || Boolean(contractEditingId);
    if (!totalDriven || contractTotalPrice === '') {
      return contractAllocations.map((row) => (Number(row.quantity) || 0) * (Number(row.unitPrice) || 0));
    }
    let allocated = 0;
    return contractAllocations.map((row, index) => {
      const rowQuantity = Number(row.quantity) || 0;
      if (index === contractAllocations.length - 1) return Number(contractTotalPrice) - allocated;
      const rowTotal = contractAllocationQuantity > 0
        ? Math.round((Number(contractTotalPrice) * rowQuantity) / contractAllocationQuantity)
        : 0;
      allocated += rowTotal;
      return rowTotal;
    });
  })();
  const contractAllocationValue = (contractPartyType === 'SPONSOR' || Boolean(contractEditingId))
    ? (contractTotalPrice === '' ? 0 : Number(contractTotalPrice))
    : contractAllocationValues.reduce((sum, value) => sum + value, 0);
  const contractPaymentTotal = contractPayments.reduce((sum, payment) => sum + (Number(payment.amount) || 0), 0);
  const primaryAllocationUnitPrice = unitPrice !== '' ? Number(unitPrice) : (selectedHardwarePrice ?? 0);
  const additionalAllocationQuantity = additionalAllocations.reduce((sum, row) => sum + (Number(row.quantity) || 0), 0);
  const primaryAllocationValue = (Number(quantity) || 0) * primaryAllocationUnitPrice;
  const newContractTotalQuantity = (Number(quantity) || 0) + additionalAllocationQuantity;
  const sponsorTotalValue = totalContractValue === '' ? 0 : Number(totalContractValue);
  const sponsorAverageUnitPrice = newContractTotalQuantity > 0
    ? Math.round((sponsorTotalValue / newContractTotalQuantity) * 100) / 100
    : 0;
  const sponsorAllocationValues = (() => {
    const quantities = [Number(quantity) || 0, ...additionalAllocations.map((row) => Number(row.quantity) || 0)];
    const totalQuantity = quantities.reduce((sum, value) => sum + value, 0);
    if (totalQuantity <= 0) return quantities.map(() => 0);
    let allocated = 0;
    return quantities.map((allocationQuantity, index) => {
      if (index === quantities.length - 1) return sponsorTotalValue - allocated;
      const allocationValue = Math.round((sponsorTotalValue * allocationQuantity) / totalQuantity);
      allocated += allocationValue;
      return allocationValue;
    });
  })();
  const newContractTotalValue = signingPartyType === 'SPONSOR'
    ? sponsorTotalValue
    : (totalContractValue !== '' ? Number(totalContractValue) : primaryAllocationValue);

  async function loadContractList(page = contractPage, size = contractItemsPerPage) {
    try {
      const search = filterSearch.trim();
      const [response, summary] = await Promise.all([
        getBusinessContracts({ page, size, search }),
        getBusinessContractSummary(search).catch((error) => {
          console.error('[Business] Failed to load contract totals', error);
          return null;
        }),
      ]);
      const rows: BusinessContractRecord[] = Array.isArray(response?.content) ? response.content as BusinessContractRecord[] : (Array.isArray(response) ? response as BusinessContractRecord[] : []);
      setContractRows(rows as BusinessContractRecord[]);
      let resolvedSummary = summary;
      const needsSummaryFallback = !resolvedSummary || (resolvedSummary.totalPrice === 0 && rows.some((row: BusinessContractRecord) => Number(row.totalPrice || 0) > 0));
      if (needsSummaryFallback) {
        try {
          const firstPage = await getBusinessContracts({ page: 0, size: 100, search });
          const pageCount = Math.max(1, Number(firstPage?.totalPages) || 1);
          const remainingPages = await Promise.all(Array.from({ length: pageCount - 1 }, (_, index) =>
            getBusinessContracts({ page: index + 1, size: 100, search })));
          const allRows: BusinessContractRecord[] = [firstPage, ...remainingPages].flatMap((pageData) =>
            Array.isArray(pageData?.content) ? pageData.content as BusinessContractRecord[] : Array.isArray(pageData) ? pageData as BusinessContractRecord[] : []);
          resolvedSummary = allRows.reduce((totals, row): BusinessContractSummary => {
            const totalPrice = Number(row.totalPrice || 0);
            const paidAmount = Number(row.paidAmount || 0);
            totals.totalPrice += totalPrice;
            totals.totalDebt += Math.max(0, totalPrice - paidAmount);
            totals.totalQuantity += Number(row.totalQuantity || 0);
            return totals;
          }, { totalPrice: 0, totalDebt: 0, totalQuantity: 0 });
        } catch (error) {
          console.error('[Business] Failed to calculate contract totals from list', error);
          resolvedSummary = rows.reduce((totals, row): BusinessContractSummary => {
            const totalPrice = Number(row.totalPrice || 0);
            totals.totalPrice += totalPrice;
            totals.totalDebt += Math.max(0, totalPrice - Number(row.paidAmount || 0));
            totals.totalQuantity += Number(row.totalQuantity || 0);
            return totals;
          }, { totalPrice: 0, totalDebt: 0, totalQuantity: 0 });
        }
      }
      if (resolvedSummary) setContractSummary(resolvedSummary);
      setContractPages(Math.max(1, Number(response?.totalPages) || 1));
      setContractTotalItems(Number(response?.totalElements ?? response?.totalItems) || rows.length);
    } catch (error) {
      console.error('[Business] Failed to load contracts', error);
      setToast({ message: 'Không tải được danh sách hợp đồng', type: 'error' });
    }
  }

  const getContractDebt = (contract: BusinessContractRecord) => Math.max(0, Number(contract.totalPrice || 0) - Number(contract.paidAmount || 0));
  const sortedContractRows = [...contractRows].sort((left, right) => {
    if (!contractSortField) return 0;
    const leftValue = contractSortField === 'totalDebt' ? getContractDebt(left)
      : contractSortField === 'totalQuantity' ? Number(left.totalQuantity || 0) : Number(left.totalPrice || 0);
    const rightValue = contractSortField === 'totalDebt' ? getContractDebt(right)
      : contractSortField === 'totalQuantity' ? Number(right.totalQuantity || 0) : Number(right.totalPrice || 0);
    return (leftValue - rightValue) * (contractSortDirection === 'asc' ? 1 : -1);
  });

  function toggleContractSort(field: 'totalPrice' | 'totalDebt' | 'totalQuantity') {
    if (contractSortField === field) setContractSortDirection((direction) => direction === 'asc' ? 'desc' : 'asc');
    else {
      setContractSortField(field);
      setContractSortDirection('desc');
    }
  }

  function openBusinessCreateModal() {
    setEditingId(null);
    setName('');
    setSigningPartyType('HOSPITAL');
    setAdditionalAllocations([]);
    setAdditionalHospitalOptions({});
    setOriginalStatus('CARING');
    setSelectedHardwareId(null);
    setSelectedHardwarePrice(null);
    setUnitPrice('');
    setUnitPriceNet('');
    setSelectedHospitalId(null);
    setSelectedHospitalPhone(null);
    setSelectedPicId(null);
    setPicDropdownOpen(false);
    setPicSearchInput('');
    setQuantity(0);
    setTotalContractValue('');
    setStatusValue('CARING');
    setStartDateValue(nowDateTimeLocal());
    setCompletionDateValue('');
    setWarrantyEnabled(false);
    setWarrantyStartDateValue('');
    setWarrantyEndDateValue('');
    setWarrantyDuration('');
    setCommission('');
    setCommissionDisplay('');
    setBankName('');
    setBankContactPerson('');
    setPaymentStatusValue('CHUA_THANH_TOAN');
    setPaidAmount('');
    setPaidAmountDisplay('');
    setPaymentDateValue('');
    setPaymentInstallments([]);
    setNotes('');
    setAttachments([]);
    setFieldErrors({});
    setPendingSubmit(null);
    setStatusConfirmOpen(false);
    setConfirmCreateOpen(false);
    setHospitalSearchInput('');
    setHospitalDropdownOpen(false);
    setLastEdited(null);
    setShowModal(true);
    void fetchHospitalOptions('');
    void fetchHardwareOptions('');
  }

  async function openContractEditModal(id: number) {
    setContractLoading(true);
    try {
      const contract = await getBusinessContract(id);
      const allocations = contract.allocations || [];
      setContractEditingId(contract.id);
      setContractEditStatus(contract.status || 'CARING');
      setContractCode(contract.contractCode || '');
      setContractPartyType(contract.signingPartyType === 'SPONSOR' ? 'SPONSOR' : 'HOSPITAL');
      setContractSponsorName(contract.signingPartyName || '');
      setContractSignerContact(contract.signingPartyContactName || '');
      setContractSignerHospitalId(contract.signingHospital?.id ?? (allocations.length === 1 ? allocations[0].hospital?.id ?? '' : ''));
      setContractTotalPrice(contract.totalPrice ?? '');
      setContractPicUserId(allocations[0]?.picUser?.id ?? '');
      setContractAllocations(allocations.map((allocation) => ({
        ...emptyContractAllocation(),
        businessProjectId: allocation.businessProjectId,
        hospitalId: allocation.hospital?.id ?? '',
        hospitalSearch: allocation.hospital?.label ?? '',
        hardwareId: allocation.hardware?.id ?? '',
        quantity: allocation.quantity ?? '',
        unitPrice: allocation.unitPrice ?? '',
        unitPriceNet: allocation.unitPriceNet ?? '',
        commission: allocation.commission ?? '',
        picUserId: allocation.picUser?.id ?? '',
        hasWarranty: Boolean(allocation.warrantyStartDate || allocation.warrantyEndDate),
        warrantyStartDate: allocation.warrantyStartDate?.slice(0, 16) || '',
        warrantyEndDate: allocation.warrantyEndDate?.slice(0, 16) || '',
      })));
      setContractStartDate(contract.startDate?.slice(0, 16) || '');
      setContractCompletionDate(contract.completionDate?.slice(0, 16) || '');
      setContractDeadline(contract.deadline?.slice(0, 16) || '');
      setContractNotes(contract.notes || '');
      setContractAttachmentUrls(contract.attachmentUrls || []);
      setContractPaymentStatus((contract.paymentStatus || 'CHUA_THANH_TOAN') as typeof contractPaymentStatus);
      setContractPayments((contract.paymentInstallments || []).map((payment) => ({
        amount: payment.amount,
        amountDisplay: formatNumber(payment.amount),
        paymentDate: payment.paymentDate?.slice(0, 16) || '',
      })));
      setContractModalOpen(true);
      void fetchHospitalOptions('');
      void fetchHardwareOptions('');
    } catch (error: any) {
      setToast({ message: error?.response?.data?.message || 'Không tải được hợp đồng để sửa', type: 'error' });
    } finally {
      setContractLoading(false);
    }
  }

  async function submitNewContract(event: React.FormEvent) {
    event.preventDefault();
    if (!canManage || contractSaving) return;
    if (!contractCode.trim()) return setToast({ message: 'Vui lòng nhập mã hợp đồng', type: 'error' });
    if (contractPartyType === 'SPONSOR' && !contractSponsorName.trim()) return setToast({ message: 'Vui lòng nhập tên đơn vị tài trợ', type: 'error' });
    if (contractPartyType === 'SPONSOR' && (contractTotalPrice === '' || Number(contractTotalPrice) <= 0)) return setToast({ message: 'Vui lòng nhập tổng tiền hợp đồng lớn hơn 0', type: 'error' });
    if (contractPartyType === 'HOSPITAL' && !contractSignerHospitalId) return setToast({ message: 'Vui lòng chọn bệnh viện ký hợp đồng', type: 'error' });
    if (contractAllocations.some((row) => !row.hospitalId || !row.hardwareId || !Number(row.quantity) || Number(row.quantity) <= 0)) {
      return setToast({ message: 'Mỗi phân bổ cần bệnh viện, phần cứng và số lượng lớn hơn 0', type: 'error' });
    }
    if (contractPaymentStatus !== 'CHUA_THANH_TOAN' && (!contractPayments.length || contractPayments.some((payment) => !Number(payment.amount) || !payment.paymentDate))) {
      return setToast({ message: 'Mỗi lần thanh toán cần số tiền và ngày thanh toán', type: 'error' });
    }
    if (contractPaymentTotal > contractAllocationValue || (contractPaymentStatus === 'THANH_TOAN_HET' && contractPaymentTotal !== contractAllocationValue)) {
      return setToast({ message: 'Tổng thanh toán phải không vượt quá giá trị hợp đồng; trạng thái đã thanh toán hết cần khớp chính xác', type: 'error' });
    }
    if (contractPartyType === 'HOSPITAL' && (contractAllocations.length !== 1 || Number(contractAllocations[0].hospitalId) !== Number(contractSignerHospitalId))) {
      return setToast({ message: 'Hợp đồng ký trực tiếp cần một phân bổ đúng bệnh viện ký', type: 'error' });
    }
    const payload: BusinessContractInput = {
      contractCode: contractCode.trim(),
      signingPartyType: contractPartyType,
      signingPartyName: contractPartyType === 'SPONSOR' ? contractSponsorName.trim() : undefined,
      signingHospitalId: contractPartyType === 'HOSPITAL' ? Number(contractSignerHospitalId) : null,
      signingPartyContactName: contractSignerContact.trim() || undefined,
      status: contractEditingId ? contractEditStatus : 'CARING',
      totalQuantity: contractAllocationQuantity,
      totalPrice: contractAllocationValue,
      paymentStatus: contractPaymentStatus,
      paidAmount: contractPaymentTotal,
      paymentInstallments: contractPayments.map((payment, index) => ({ installmentNumber: index + 1, amount: Number(payment.amount) || 0, paymentDate: toLocalDateTimeStr(payment.paymentDate) || '' })),
      startDate: toLocalDateTimeStr(contractStartDate),
      completionDate: toLocalDateTimeStr(contractCompletionDate),
      deadline: toLocalDateTimeStr(contractDeadline),
      notes: contractNotes.trim() || undefined,
      attachmentUrls: contractAttachmentUrls,
      allocations: contractAllocations.map((row, index) => ({
        businessProjectId: row.businessProjectId,
        hospitalId: Number(row.hospitalId), hardwareId: Number(row.hardwareId), quantity: Number(row.quantity),
        unitPrice: contractPartyType === 'SPONSOR' ? contractAverageUnitPrice : Number(row.unitPrice) || 0,
        unitPriceNet: row.unitPriceNet === '' ? null : Number(row.unitPriceNet),
        totalPrice: contractAllocationValues[index],
        commission: Number(row.commission) || 0, picUserId: contractPicUserId === '' ? null : Number(contractPicUserId),
        hasWarranty: row.hasWarranty,
        warrantyStartDate: row.hasWarranty ? toLocalDateTimeStr(row.warrantyStartDate) : undefined,
        warrantyEndDate: row.hasWarranty ? toLocalDateTimeStr(row.warrantyEndDate) : undefined,
      })),
    };
    setContractSaving(true);
    try {
      if (contractEditingId) await updateBusinessContract(contractEditingId, payload, canManage);
      else await createBusinessContract(payload, canManage);
      setContractModalOpen(false);
      setContractEditingId(null);
      setContractPage(0);
      await loadContractList(0);
      setReloadKey((key) => key + 1);
      setToast({ message: contractEditingId ? 'Đã cập nhật hợp đồng' : 'Đã tạo hợp đồng', type: 'success' });
    } catch (error: any) {
      const data = error?.response?.data;
      setToast({ message: data?.message || data?.error || error?.message || (contractEditingId ? 'Không cập nhật được hợp đồng' : 'Không tạo được hợp đồng'), type: 'error' });
    } finally {
      setContractSaving(false);
    }
  }

  async function showContractDetails(id: number) {
    setContractLoading(true);
    try { setContractDetails(await getBusinessContract(id)); }
    catch (error) { console.error(error); setToast({ message: 'Không tải được chi tiết hợp đồng', type: 'error' }); }
    finally { setContractLoading(false); }
  }

  async function changeContractStatus(id: number, status: string) {
    try {
      await updateBusinessContractStatus(id, status, canManage);
      await loadContractList();
      setReloadKey((key) => key + 1);
      setToast({ message: 'Đã cập nhật trạng thái hợp đồng', type: 'success' });
    } catch (error: any) {
      setToast({ message: error?.response?.data?.message || 'Không cập nhật được trạng thái hợp đồng', type: 'error' });
    }
  }

  // Parse duration string để lấy số năm và số tháng
  function parseWarrantyDuration(duration: string): { years: number; months: number } {
    if (!duration || !duration.trim()) return { years: 0, months: 0 };

    // Tìm số năm: "1 năm", "2 năm", etc.
    const yearMatch = duration.match(/(\d+)\s*năm/i);
    const years = yearMatch ? parseInt(yearMatch[1], 10) : 0;

    // Tìm số tháng: "6 tháng", "3 tháng", etc.
    const monthMatch = duration.match(/(\d+)\s*tháng/i);
    const months = monthMatch ? parseInt(monthMatch[1], 10) : 0;

    return { years, months };
  }

  // Helper: Tính ngày kết thúc từ ngày bắt đầu + duration string
  function calculateWarrantyEndDate(startDate: string, duration: string): string {
    if (!startDate || !duration || !duration.trim()) return '';

    const { years, months } = parseWarrantyDuration(duration);
    if (years === 0 && months === 0) return '';

    try {
      const start = new Date(startDate);
      if (isNaN(start.getTime())) return '';

      const end = new Date(start);
      end.setFullYear(start.getFullYear() + years);
      end.setMonth(start.getMonth() + months);

      // Format về datetime-local format (YYYY-MM-DDTHH:mm)
      const yyyy = end.getFullYear();
      const mm = String(end.getMonth() + 1).padStart(2, '0');
      const dd = String(end.getDate()).padStart(2, '0');
      const hh = String(start.getHours()).padStart(2, '0');
      const min = String(start.getMinutes()).padStart(2, '0');

      return `${yyyy}-${mm}-${dd}T${hh}:${min}`;
    } catch {
      return '';
    }
  }

  // Tự động tính ngày kết thúc khi thay đổi ngày bắt đầu hoặc duration
  useEffect(() => {
    // Chỉ tự động tính nếu người dùng chưa chỉnh sửa endDate thủ công
    if (isWarrantyEndDateManuallyEdited) return;

    if (warrantyEnabled && warrantyStartDateValue && warrantyDuration && warrantyDuration.trim()) {
      const calculatedEndDate = calculateWarrantyEndDate(warrantyStartDateValue, warrantyDuration);
      if (calculatedEndDate) {
        setWarrantyEndDateValue(calculatedEndDate);
      }
    }
  }, [warrantyEnabled, warrantyStartDateValue, warrantyDuration, isWarrantyEndDateManuallyEdited]);

  // Reset flag khi modal đóng hoặc warrantyEnabled thay đổi
  useEffect(() => {
    if (!showModal || !warrantyEnabled) {
      setIsWarrantyEndDateManuallyEdited(false);
    }
  }, [showModal, warrantyEnabled]);

  async function loadBusinessPicOptions() {
    try {
      const list = await getBusinessPicOptions();
      const baseOptions = Array.isArray(list)
        ? list.map((item: any) => ({
          id: Number(item?.id ?? 0),
          label: String(item?.label ?? ''),
          subLabel: item?.subLabel ? String(item.subLabel) : undefined,
          phone: item?.phone ? String(item.phone) : null,
        }))
        : [];

      // ✅ Lấy tất cả users và filter SUPERADMIN - CHỈ GỌI KHI USER LÀ SUPERADMIN
      let superAdminOptions: Array<{ id: number; label: string; subLabel?: string }> = [];
      // ✅ Guard: chỉ gọi getAllUsers() nếu user là SUPERADMIN
      if (isSuperAdmin) {
        try {
          const res = await getAllUsers({ page: 0, size: 200 });
          const content = Array.isArray(res?.content)
            ? res.content
            : Array.isArray(res)
              ? res
              : [];
          superAdminOptions = content
            .filter((user: any) => {
              const roles = user?.roles;
              if (!roles) return false;
              const roleArr = Array.isArray(roles) ? roles : [];
              return roleArr.some((r: any) => {
                if (!r) return false;
                if (typeof r === 'string') return r.toUpperCase() === 'SUPERADMIN';
                const roleName = r.roleName ?? r.role_name ?? r.role;
                return typeof roleName === 'string' && roleName.toUpperCase() === 'SUPERADMIN';
              });
            })
            .map((user: any) => ({
              id: Number(user?.id ?? 0),
              label: String(user?.fullname ?? user?.fullName ?? user?.username ?? user?.email ?? `User #${user?.id ?? ''}`),
              subLabel: user?.email ? String(user.email) : undefined,
              phone: user?.phone ? String(user.phone).trim() : null,
            }));
        } catch (err) {
          // ignore if superadmin endpoint not accessible
          // console.warn('Failed to fetch superadmin users for PIC options', err);
        }
      }

      const mergedMap = new Map<number, { id: number; label: string; subLabel?: string; phone?: string | null }>();
      [...baseOptions, ...superAdminOptions].forEach((opt) => {
        if (!opt || !opt.id) return;
        if (!opt.label || !opt.label.trim()) return;
        if (!mergedMap.has(opt.id)) {
          mergedMap.set(opt.id, { ...opt, label: opt.label.trim() });
        }
      });

      const merged = Array.from(mergedMap.values()).sort((a, b) =>
        a.label.localeCompare(b.label, 'vi', { sensitivity: 'base' })
      );

      setBusinessPicOptionsState((prev) => {
        if (selectedPicId && !merged.some((opt) => opt.id === selectedPicId)) {
          const existing = prev.find((opt) => opt.id === selectedPicId);
          return existing ? [...merged, existing] : merged;
        }
        return merged;
      });
    } catch (err) {
      console.error('Failed to load business PIC options', err);
      setBusinessPicOptionsState([]);
    }
  }

  React.useEffect(() => {
    fetchHardwareOptions('');
    // KHÔNG load tất cả bệnh viện khi mount - chỉ load khi user search
    // fetchHospitalOptions('');
    loadBusinessPicOptions();
  }, []);
  React.useEffect(() => {
    return () => {
      if (reloadTimeoutRef.current) {
        window.clearTimeout(reloadTimeoutRef.current);
      }
    };
  }, []);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  React.useEffect(() => { loadList(currentPage, itemsPerPage); }, [currentPage, itemsPerPage, reloadKey, sortField, sortDirection]);
  React.useEffect(() => {
    if (contractView) void loadContractList(contractPage);
  }, [contractView, contractPage, contractItemsPerPage, filterSearch, reloadKey]);

  function handleSort(field: BusinessSortField) {
    const nextDirection: SortDirection = sortField === field && sortDirection === 'asc' ? 'desc' : 'asc';
    setSortField(field);
    setSortDirection(nextDirection);
    setCurrentPage(0);
  }

  function renderSortIndicator(field: BusinessSortField) {
    const isActive = sortField === field;
    return (
      <span
        aria-hidden="true"
        className={`text-sm leading-none transition-colors ${isActive ? 'text-blue-600 dark:text-blue-400' : 'text-gray-400 group-hover:text-gray-600 dark:text-gray-500 dark:group-hover:text-gray-300'}`}
      >
        {isActive ? (sortDirection === 'asc' ? '↑' : '↓') : '↕'}
      </span>
    );
  }

  const scheduleReload = React.useCallback((options?: { resetPage?: boolean; delay?: number }) => {
    const { resetPage = false, delay = 0 } = options || {};
    if (reloadTimeoutRef.current) {
      window.clearTimeout(reloadTimeoutRef.current);
    }
    const execute = () => {
      if (resetPage) setCurrentPage(0);
      setReloadKey((key) => key + 1);
      reloadTimeoutRef.current = null;
    };
    reloadTimeoutRef.current = window.setTimeout(execute, delay > 0 ? delay : 0);
  }, []);

  // Debounce hospital search - chỉ load khi user nhập ít nhất 2 ký tự
  React.useEffect(() => {
    const timer = setTimeout(() => {
      // Chỉ search khi có ít nhất 2 ký tự để tránh load quá nhiều dữ liệu
      if (hospitalSearchInput && hospitalSearchInput.trim().length >= 2) {
        fetchHospitalOptions(hospitalSearchInput);
      } else if (hospitalSearchInput && hospitalSearchInput.trim().length === 0) {
        // Nếu xóa hết, clear options
        setHospitalOptions([]);
      } else {
        // Nếu chỉ có 1 ký tự, không load
        setHospitalOptions([]);
      }
    }, 300);
    return () => clearTimeout(timer);
  }, [hospitalSearchInput]);

  React.useEffect(() => {
    if (!initialSearchAppliedRef.current) {
      initialSearchAppliedRef.current = true;
      return;
    }
    if (searchFilterTimeoutRef.current) {
      window.clearTimeout(searchFilterTimeoutRef.current);
    }
    searchFilterTimeoutRef.current = window.setTimeout(() => {
      scheduleReload({ resetPage: true });
    }, 400);
    return () => {
      if (searchFilterTimeoutRef.current) {
        window.clearTimeout(searchFilterTimeoutRef.current);
      }
    };
  }, [filterSearch, scheduleReload]);

  React.useEffect(() => {
    if (!initialStatusAppliedRef.current) {
      initialStatusAppliedRef.current = true;
      return;
    }
    scheduleReload({ resetPage: true });
  }, [filterStatus, scheduleReload]);

  React.useEffect(() => {
    scheduleReload({ resetPage: true });
  }, [filterPaymentStatus, scheduleReload]);

  React.useEffect(() => {
    if (!initialDateAppliedRef.current) {
      initialDateAppliedRef.current = true;
      return;
    }
    scheduleReload({ resetPage: true });
  }, [filterStartFrom, filterStartTo, scheduleReload]);

  React.useEffect(() => {
    if (!initialPicAppliedRef.current) {
      initialPicAppliedRef.current = true;
      return;
    }
    scheduleReload({ resetPage: true });
  }, [filterPicId, scheduleReload]);

  React.useEffect(() => {
    if (!picDropdownOpen) return;
    const handleClickOutside = (event: MouseEvent) => {
      if (picDropdownRef.current && !picDropdownRef.current.contains(event.target as Node)) {
        setPicDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [picDropdownOpen]);

  React.useEffect(() => {
    if (!picDropdownOpen) {
      setPicSearchInput('');
    }
  }, [picDropdownOpen]);

  // Close dropdown when clicking outside
  React.useEffect(() => {
    if (!hospitalDropdownOpen) return;
    const handleClickOutside = (event: MouseEvent) => {
      const target = event.target as HTMLElement;
      if (!target.closest('.hospital-dropdown-container')) {
        setHospitalDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [hospitalDropdownOpen]);

  function applyFilters() {
    scheduleReload({ resetPage: true });
  }

  function clearFilters() {
    setFilterStartFrom('');
    setFilterStartTo('');
    setFilterStatus('ALL');
    setFilterPaymentStatus('ALL');
    setFilterSearch('');
    setFilterPicId(null);
    scheduleReload({ resetPage: true });
  }

  async function handleSubmit(e?: React.FormEvent) {
    if (e) e.preventDefault();
    if (!canManage) return setToast({ message: 'Bạn không có quyền thực hiện thao tác này', type: 'error' });

    // Clear previous errors
    const errors: Record<string, string> = {};

    // validation
    if (!name || name.trim().length === 0) errors.name = 'Mã hợp đồng là bắt buộc';

    // Check duplicate contract code (name) - check in current items first
    if (name && name.trim().length > 0) {
      const trimmedName = name.trim();
      const candidateLower = trimmedName.toLowerCase();
      const candidateNormalized = normalizeBusinessContractName(trimmedName);
      const matchesExistingName = (value?: string | null) => {
        const existingTrimmed = (value ?? '').toString().trim();
        if (!existingTrimmed) return false;
        if (existingTrimmed.toLowerCase() === candidateLower) return true;
        const existingNormalized = normalizeBusinessContractName(existingTrimmed);
        if (existingNormalized && candidateNormalized) {
          return existingNormalized === candidateNormalized;
        }
        return false;
      };

      const duplicate = items.find(item => {
        // Exclude current editing item if in edit mode
        if (editingId && item.id === editingId) return false;
        return matchesExistingName(item.name);
      });
      if (duplicate) {
        errors.name = 'Mã hợp đồng đã được sử dụng';
      }

      // If no duplicate found in current items, check via API with search (optimized: only fetch first 100 matches)
      if (!duplicate) {
        try {
          // Use search to find potential duplicates instead of fetching all records
          const searchResults = await getBusinesses({ page: 0, size: 100, search: trimmedName });
          const allItems = Array.isArray(searchResults?.content) ? searchResults.content : (Array.isArray(searchResults) ? searchResults : []);
          const duplicateInAll = allItems.find((item: BusinessItem) => {
            // Exclude current editing item if in edit mode
            if (editingId && item.id === editingId) return false;
            return matchesExistingName(item.name);
          });
          if (duplicateInAll) {
            errors.name = 'Mã hợp đồng đã được sử dụng';
          }
        } catch (err) {
          // If API fails, rely on items check only
          // console.warn('Failed to check duplicate contract code via API', err);
        }
      }
    }

    if (!selectedHospitalId) errors.selectedHospitalId = 'Vui lòng chọn bệnh viện';
    // if (!selectedHardwareId) errors.selectedHardwareId = 'Vui lòng chọn phần cứng';
    if (businessPicOptionsState.length > 0 && !selectedPicId) errors.selectedPicId = 'Vui lòng chọn người phụ trách';
    if (!editingId) {
      if (!selectedHardwareId) errors.selectedHardwareId = 'Vui lòng chọn phần cứng';
      if (!quantity || Number(quantity) <= 0) errors.quantity = 'Số lượng phải lớn hơn 0';
      if (signingPartyType === 'SPONSOR' && !bankName.trim()) errors.bankName = 'Vui lòng nhập đơn vị tài trợ ký hợp đồng';
      if (signingPartyType === 'SPONSOR' && (totalContractValue === '' || Number(totalContractValue) <= 0)) errors.totalContractValue = 'Vui lòng nhập tổng tiền hợp đồng lớn hơn 0';
      if (additionalAllocations.some((allocation) => !allocation.hospitalId || !allocation.hardwareId || !Number(allocation.quantity) || Number(allocation.quantity) <= 0)) {
        errors.additionalAllocations = 'Mỗi phân bổ bổ sung cần bệnh viện, phần cứng và số lượng lớn hơn 0';
      }
      if (additionalAllocations.some((allocation) => allocation.hasWarranty && (!allocation.warrantyStartDate || !allocation.warrantyEndDate))) {
        errors.additionalAllocations = 'Phân bổ có bảo hành cần đủ ngày bắt đầu và ngày kết thúc';
      }
    }
    if (quantity !== '' && Number(quantity) < 0) {
      errors.quantity = 'Số lượng không được nhỏ hơn 0';
    }
    if (paymentStatusValue === 'DA_THANH_TOAN') {
      if (!paymentInstallments.length) errors.paidAmount = 'Vui lòng nhập ít nhất một lần thanh toán';
      if (paymentInstallments.length > 7) errors.paidAmount = 'Chỉ được nhập tối đa 7 lần thanh toán';
      if (paymentInstallments.some((item) => item.amount === '' || Number(item.amount) <= 0 || !item.paymentDate)) {
        errors.paidAmount = 'Mỗi lần thanh toán phải có số tiền lớn hơn 0 và ngày thanh toán';
      }
      const installmentTotal = paymentInstallments.reduce((sum, item) => sum + (item.amount === '' ? 0 : Number(item.amount)), 0);
      const total = !editingId ? newContractTotalValue : computeTotal();
      if (total > 0 && installmentTotal > total) errors.paidAmount = 'Tổng các lần thanh toán không được vượt quá thành tiền';
      if (!editingId && total > 0 && installmentTotal >= total) errors.paidAmount = 'Thanh toán một phần phải nhỏ hơn tổng giá trị hợp đồng';
    } else if (paymentStatusValue === 'THANH_TOAN_HET' && (!paymentDateValue || !paymentDateValue.trim())) {
      errors.paymentDateValue = 'Vui lòng nhập ngày thanh toán';
    }

    // Ensure startDate is set (default to now) so backend always receives a start date
    const finalStart = startDateValue && startDateValue.trim() !== '' ? startDateValue : nowDateTimeLocal();
    // Optional warranty block validation
    if (warrantyEnabled) {
      if (!warrantyStartDateValue || warrantyStartDateValue.trim() === '') {
        errors.warrantyStartDateValue = 'Vui lòng nhập ngày bắt đầu bảo hành';
      }
      // Chỉ require ngày kết thúc nếu không có duration
      if (!warrantyEndDateValue || warrantyEndDateValue.trim() === '') {
        if (!warrantyDuration || !warrantyDuration.trim()) {
          errors.warrantyEndDateValue = 'Vui lòng nhập ngày hết hạn bảo hành hoặc thời hạn bảo hành';
        }
      }
      if (warrantyStartDateValue && warrantyEndDateValue) {
        try {
          const wStart = new Date(warrantyStartDateValue);
          const wEnd = new Date(warrantyEndDateValue);
          if (wEnd.getTime() < wStart.getTime()) {
            errors.warrantyEndDateValue = 'Ngày hết hạn bảo hành phải sau ngày bắt đầu bảo hành';
          }
        } catch {
          // ignore parse errors, backend will validate further
        }
      }
    }

    // If there are validation errors, set them and stop
    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      return;
    }

    // Clear errors if validation passes
    setFieldErrors({});

    const finalUnitPrice = unitPrice !== '' ? Number(unitPrice) : (selectedHardwarePrice ?? null);
    if (!editingId) {
      const contractPayload: BusinessContractInput = {
        contractCode: name.trim(),
        signingPartyType,
        signingPartyName: signingPartyType === 'SPONSOR' ? bankName.trim() : undefined,
        signingPartyContactName: signingPartyType === 'SPONSOR' ? bankContactPerson.trim() || undefined : undefined,
        signingHospitalId: signingPartyType === 'HOSPITAL' ? selectedHospitalId : null,
        status: statusValue,
        totalQuantity: newContractTotalQuantity,
        totalPrice: newContractTotalValue,
        paymentStatus: paymentStatusValue,
        paidAmount: paymentStatusValue === 'CHUA_THANH_TOAN' ? undefined : paymentStatusValue === 'THANH_TOAN_HET' ? newContractTotalValue : paymentInstallments.reduce((sum, payment) => sum + (Number(payment.amount) || 0), 0),
        paymentDate: paymentStatusValue === 'THANH_TOAN_HET' ? toLocalDateTimeStr(paymentDateValue) : paymentStatusValue === 'DA_THANH_TOAN' ? toLocalDateTimeStr(paymentInstallments[paymentInstallments.length - 1]?.paymentDate) : undefined,
        paymentInstallments: paymentStatusValue === 'DA_THANH_TOAN' ? paymentInstallments.map((payment, index) => ({ installmentNumber: index + 1, amount: Number(payment.amount), paymentDate: toLocalDateTimeStr(payment.paymentDate) || '' })) : [],
        startDate: toLocalDateTimeStr(finalStart),
        completionDate: toLocalDateTimeStr(completionDateValue),
        notes: notes.trim() || undefined,
        attachmentUrls: attachments.map((attachment) => attachment.url),
        allocations: [
          {
            hospitalId: Number(selectedHospitalId), hardwareId: Number(selectedHardwareId), quantity: Number(quantity),
            unitPrice: signingPartyType === 'SPONSOR' ? sponsorAverageUnitPrice : finalUnitPrice,
            unitPriceNet: unitPriceNet === '' ? null : Number(unitPriceNet),
            totalPrice: signingPartyType === 'SPONSOR' ? sponsorAllocationValues[0] : newContractTotalValue,
            commission: commission === '' ? 0 : Number(commission), picUserId: selectedPicId,
            hasWarranty: warrantyEnabled,
            warrantyStartDate: warrantyEnabled ? toLocalDateTimeStr(warrantyStartDateValue) : undefined,
            warrantyEndDate: warrantyEnabled ? toLocalDateTimeStr(warrantyEndDateValue) : undefined,
          },
          ...additionalAllocations.map((allocation, index) => ({
            hospitalId: Number(allocation.hospitalId), hardwareId: Number(allocation.hardwareId), quantity: Number(allocation.quantity),
            unitPrice: sponsorAverageUnitPrice, unitPriceNet: allocation.unitPriceNet === '' ? null : Number(allocation.unitPriceNet),
            totalPrice: sponsorAllocationValues[index + 1] || 0,
            commission: Number(allocation.commission) || 0, picUserId: selectedPicId,
            hasWarranty: allocation.hasWarranty,
            warrantyStartDate: allocation.hasWarranty ? toLocalDateTimeStr(allocation.warrantyStartDate) : undefined,
            warrantyEndDate: allocation.hasWarranty ? toLocalDateTimeStr(allocation.warrantyEndDate) : undefined,
          })),
        ],
      };
      setSaving(true);
      try {
        await createBusinessContract(contractPayload, canManage);
        setToast({ message: 'Tạo thành công', type: 'success' });
        setShowModal(false);
        setEditingId(null);
        setSigningPartyType('HOSPITAL');
        setAdditionalAllocations([]);
        setAdditionalHospitalOptions({});
        setReloadKey((key) => key + 1);
        await loadList(0, itemsPerPage);
        await loadContractList(0);
      } catch (error: any) {
        const response = error?.response?.data;
        setToast({ message: response?.message || response?.error || error?.message || 'Lỗi khi tạo hợp đồng', type: 'error' });
      } finally {
        setSaving(false);
      }
      return;
    }
    const payload: Record<string, unknown> = {
      name,
      hospitalId: selectedHospitalId,
      hardwareId: selectedHardwareId,
      quantity,
      status: statusValue,
      startDate: toLocalDateTimeStr(finalStart),
      completionDate: toLocalDateTimeStr(completionDateValue),
      // some backends use 'finishDate' instead of 'completionDate' — include both to be safe
      finishDate: toLocalDateTimeStr(completionDateValue),
      warrantyEndDate: warrantyEnabled && warrantyEndDateValue && warrantyEndDateValue.trim() !== '' ? toLocalDateTimeStr(warrantyEndDateValue) : null,
      hasWarranty: warrantyEnabled, // Gửi flag để backend biết có tự động tạo MaintainContract
      picUserId: selectedPicId ?? null,
      bankName: bankName?.trim() || null,
      bankContactPerson: bankContactPerson?.trim() || null,
      unitPrice: finalUnitPrice,
      unitPriceNet: unitPriceNet !== '' ? Number(unitPriceNet) : null,
      totalPrice: totalContractValue !== '' ? Number(totalContractValue) : null,
      paymentStatus: paymentStatusValue,
      paidAmount:
        paymentStatusValue === 'THANH_TOAN_HET'
          ? (totalContractValue !== '' ? Number(totalContractValue) : (finalUnitPrice != null && quantity ? finalUnitPrice * (typeof quantity === 'number' ? quantity : 0) : null))
          : (paymentStatusValue === 'DA_THANH_TOAN'
            ? paymentInstallments.reduce((sum, item) => sum + (item.amount === '' ? 0 : Number(item.amount)), 0)
            : null),
      paymentDate:
        (paymentStatusValue === 'DA_THANH_TOAN' || paymentStatusValue === 'THANH_TOAN_HET')
          ? toLocalDateTimeStr(
              paymentStatusValue === 'DA_THANH_TOAN'
                ? paymentInstallments[paymentInstallments.length - 1]?.paymentDate || null
                : paymentDateValue || null,
            )
          : null,
      paymentInstallments: paymentStatusValue === 'DA_THANH_TOAN'
        ? paymentInstallments.map((item, index) => ({
            installmentNumber: index + 1,
            amount: Number(item.amount),
            paymentDate: toLocalDateTimeStr(item.paymentDate),
          }))
        : [],
      notes: notes?.trim() || null,
      attachmentUrls: attachments.map(a => a.url),
    };
    // Optional warranty start date (only send when enabled)
    if (warrantyEnabled && warrantyStartDateValue && warrantyStartDateValue.trim() !== '') {
      payload.warrantyStartDate = toLocalDateTimeStr(warrantyStartDateValue);
    }

    // commission is entered directly as amount
    if (commission !== '') {
      const commissionValue = Number(commission);
      // console.log('Submitting commission:', commission, 'As number:', commissionValue);
      payload.commission = commissionValue;
    }

    const isUpdate = Boolean(editingId);

    // Check nếu đang tạo mới (không phải edit) và bệnh viện đã có hợp đồng
    // Optimized: Only fetch first page to check if hospital has any existing business
    if (!isUpdate && selectedHospitalId) {
      try {
        // Fetch only first page (10 items) to check if hospital has existing business
        const existingBusinesses = await getBusinesses({ page: 0, size: 10 });
        const allItems = Array.isArray(existingBusinesses?.content) ? existingBusinesses.content : (Array.isArray(existingBusinesses) ? existingBusinesses : []);
        const hasExisting = allItems.some((item: BusinessItem) => {
          return item.hospital?.id === selectedHospitalId;
        });

        if (hasExisting) {
          // Tìm tên bệnh viện từ các nguồn
          let hospitalName = "bệnh viện này";
          if (selectedHospitalId) {
            // Tìm trong hospitalOptions trước (nhanh nhất)
            const hospitalOpt = hospitalOptions.find(h => h.id === selectedHospitalId);
            if (hospitalOpt?.label) {
              hospitalName = hospitalOpt.label;
            } else {
              // Tìm trong items
              const existingItem = items.find(h => h.hospital?.id === selectedHospitalId);
              if (existingItem?.hospital?.label) {
                hospitalName = existingItem.hospital.label;
              } else {
                // Tìm trong existingBusinesses
                const existingBusiness = allItems.find((item: BusinessItem) => item.hospital?.id === selectedHospitalId);
                if (existingBusiness?.hospital?.label) {
                  hospitalName = existingBusiness.hospital.label;
                }
              }
            }
          }
          setHospitalNameForConfirm(hospitalName);
          setPendingCreateSubmit({ payload, isUpdate: false, successMessage: undefined });
          setConfirmCreateOpen(true);
          return;
        }
      } catch (e) {
        // console.warn("Failed to check existing business contracts, proceeding anyway", e);
      }
    }

    const requireConfirm = statusValue === 'CONTRACTED' && originalStatus !== 'CONTRACTED';
    if (requireConfirm && !statusConfirmOpen) {
      setPendingSubmit({ payload, isUpdate, successMessage: 'Chuyển trạng thái thành công' });
      setStatusConfirmOpen(true);
      return;
    }

    await submitBusiness(payload, isUpdate, requireConfirm ? 'Chuyển trạng thái thành công' : undefined);
  }

  async function submitBusiness(
    payload: Record<string, unknown>,
    isUpdate: boolean,
    successMessage?: string,
  ) {
    setPendingSubmit(null);
    setStatusConfirmOpen(false);
    setSaving(true);
    try {
      if (isUpdate) {
        if (!editingId) throw new Error('Không xác định được ID để cập nhật');
        await updateBusiness(editingId, payload, canManage);
      } else {
        await createBusiness(payload, canManage);
      }
      setToast({ message: successMessage ?? (isUpdate ? 'Cập nhật thành công' : 'Tạo thành công'), type: 'success' });
      setName('');
      setSelectedHardwareId(null);
      setSelectedHardwarePrice(null);
      setUnitPrice('');
      setUnitPriceNet('');
      setQuantity(0);
      setTotalContractValue('');
      setStatusValue('CARING');
      setOriginalStatus('CARING');
      setCommission('');
      setCommissionDisplay('');
      setSelectedHospitalId(null);
      setSelectedHospitalPhone(null);
      setSelectedPicId(null);
      setHospitalSearchInput('');
      setCompletionDateValue('');
      setWarrantyEnabled(false);
      setWarrantyStartDateValue('');
      setWarrantyEndDateValue('');
      setWarrantyDuration('');
      setStartDateValue(nowDateTimeLocal());
      setBankName('');
      setBankContactPerson('');
      setNotes('');
      setAttachments([]);
      setEditingId(null);
      setLastEdited(null);
      setShowModal(false);
      // reload the first page so the new item is visible
      setCurrentPage(0);
      await loadList(0, itemsPerPage);
      await loadBusinessPicOptions();
    } catch (err: any) {
      console.error('Error saving business:', err);
      console.error('Error response:', err?.response);
      console.error('Error response data:', err?.response?.data);

      // Lấy message lỗi từ API response - thử nhiều cách
      let errorMessage = 'Lỗi khi lưu dữ liệu';

      if (err?.response?.data) {
        const data = err.response.data;
        // Thử các trường có thể chứa message
        errorMessage = data.message
          || data.data
          || data.error
          || (typeof data === 'string' ? data : JSON.stringify(data));
      } else if (err?.message) {
        errorMessage = err.message;
      }

      // Log để debug
      console.log('Extracted error message:', errorMessage);

      // Hiển thị toast notification ở góc phải trên để không bị che bởi modal
      // Sử dụng hotToast.error với position top-right và z-index cao
      hotToast.error(errorMessage, {
        duration: 6000,
        position: 'top-right',
        style: {
          background: '#fee2e2',
          color: '#991b1b',
          padding: '16px 20px',
          borderRadius: '8px',
          fontSize: '14px',
          fontWeight: '500',
          maxWidth: '600px',
          zIndex: 100004, // Cao hơn modal (z-[110] = 110) và Toaster default
          boxShadow: '0 10px 25px rgba(0, 0, 0, 0.2)',
        },
        className: 'business-error-toast',
      });

      // Giữ lại toast cũ để tương thích (nếu có UI hiển thị toast cũ)
      setToast({ message: errorMessage, type: 'error' });
    } finally {
      setSaving(false);
    }
  }

  function computeTotal() {
    return totalContractValue !== '' ? Number(totalContractValue) : 0;
  }

  const handleQuantityChange = (qtyVal: number | '') => {
    setQuantity(qtyVal);
    clearFieldError('quantity');

    // For sponsor contracts, the contract total is entered once and is not
    // recalculated from the first hospital's quantity or hardware price.
    if (!editingId && signingPartyType === 'SPONSOR') return;

    const q = qtyVal !== '' ? Number(qtyVal) : 0;
    if (qtyVal === '' || q === 0) {
      setUnitPrice('');
    } else {
      if (lastEdited === 'total') {
        if (totalContractValue !== '') {
          setUnitPrice(Math.round(Number(totalContractValue) / q));
        }
      } else if (lastEdited === 'price') {
        if (unitPrice !== '') {
          setTotalContractValue(Number(unitPrice) * q);
        }
      } else {
        // Fallback when lastEdited is null
        if (unitPrice !== '') {
          setTotalContractValue(Number(unitPrice) * q);
        } else if (totalContractValue !== '') {
          setUnitPrice(Math.round(Number(totalContractValue) / q));
        } else {
          setTotalContractValue('');
        }
      }
    }
  };

  const handleUnitPriceChange = (priceVal: number | '') => {
    setUnitPrice(priceVal);
    setLastEdited('price');
    clearFieldError('unitPrice');

    const q = quantity !== '' ? Number(quantity) : 0;
    if (priceVal !== '') {
      setTotalContractValue(priceVal * q);
    } else if (totalContractValue !== '' && q > 0) {
      // Keep total contract value
    } else {
      setTotalContractValue('');
    }
  };

  const handleTotalContractValueChange = (totalVal: number | '') => {
    setTotalContractValue(totalVal);
    setLastEdited('total');
    clearFieldError('totalContractValue');

    if (!editingId && signingPartyType === 'SPONSOR') return;

    const q = quantity !== '' ? Number(quantity) : 0;
    if (totalVal !== '' && q > 0) {
      setUnitPrice(Math.round(Number(totalVal) / q));
    }
  };

  async function exportExcel() {
    setExporting(true);
    try {
      // Fetch every matching page instead of relying on a single oversized request.
      const exportPageSize = 100;
      const exportBatchSize = 5;
      const params: Record<string, unknown> = {
        size: exportPageSize,
        sortBy: sortField ?? 'id',
        sortDir: sortField ? sortDirection : 'asc',
      };
      const trimmedSearch = filterSearch.trim();
      if (trimmedSearch) params.search = trimmedSearch;
      if (filterStatus && filterStatus !== 'ALL') params.status = filterStatus;
      if (filterPaymentStatus && filterPaymentStatus !== 'ALL') params.paymentStatus = filterPaymentStatus;
      if (filterPicId) params.picUserId = filterPicId;
      const startFromParam = normalizeDateForStart(filterStartFrom);
      const startToParam = normalizeDateForEnd(filterStartTo);
      if (startFromParam) params.startDateFrom = startFromParam;
      if (startToParam) params.startDateTo = startToParam;

      const firstPage = await getBusinesses({ ...params, page: 0 });
      let content: Array<Record<string, unknown>> = Array.isArray(firstPage?.content)
        ? firstPage.content
        : (Array.isArray(firstPage) ? firstPage : []);
      const totalPagesValue = Number(firstPage?.totalPages);
      const totalPages = Number.isFinite(totalPagesValue) && totalPagesValue > 0
        ? Math.floor(totalPagesValue)
        : 1;

      // Limit concurrent requests so a large export does not overload the API.
      for (let batchStart = 1; batchStart < totalPages; batchStart += exportBatchSize) {
        const batchEnd = Math.min(batchStart + exportBatchSize, totalPages);
        const pageRequests = Array.from(
          { length: batchEnd - batchStart },
          (_, index) => getBusinesses({ ...params, page: batchStart + index }),
        );
        const responses = await Promise.all(pageRequests);
        responses.forEach((response) => {
          const pageContent = Array.isArray(response?.content)
            ? response.content
            : (Array.isArray(response) ? response : []);
          content.push(...pageContent);
        });
      }

      // Keep a local PIC guard so exports remain correct against older API deployments.
      if (filterPicId) {
        content = content.filter((item) => {
          const picRaw = item['picUser'] ?? item['pic_user'];
          if (!picRaw || typeof picRaw !== 'object') return false;
          const picId = Number((picRaw as Record<string, unknown>)['id']);
          return Number.isFinite(picId) && picId === filterPicId;
        });
      }

      // Normalize
      const allItems = content.map((c) => {
        const unit = c['unitPrice'] ?? c['unit_price'];
        const total = c['totalPrice'] ?? c['total_price'];
        const comm = c['commission'];
        const qty = c['quantity'] ?? c['qty'] ?? c['amount'];
        const start = (c['startDate'] ?? c['start_date']) as string | undefined | null;
        const completion = (c['completionDate'] ?? c['finishDate'] ?? c['completion_date']) as string | undefined | null;
        const warrantyEnd = (c['warrantyEndDate'] ?? c['warranty_end_date']) as string | undefined | null;
        const picRaw = c['picUser'] ?? c['pic_user'] ?? null;
        let picLabel = '';
        if (picRaw && typeof picRaw === 'object') {
          const pr = picRaw as Record<string, unknown>;
          picLabel = String(pr['label'] ?? pr['name'] ?? '');
        }
        const deliveries: NonNullable<BusinessItem['deliveries']> = Array.isArray(c['deliveries'])
          ? c['deliveries'] as NonNullable<BusinessItem['deliveries']>
          : [];
        const allocations = deliveries.flatMap((delivery) => delivery.allocations ?? []);
        const poCodes = Array.from(new Set(
          allocations.map((allocation) => allocation.poCode?.trim())
            .filter((poCode): poCode is string => Boolean(poCode)),
        )).join(', ');
        const serialsByPo = new Map<string, Set<string>>();
        allocations.forEach((allocation) => {
          const poCode = allocation.poCode?.trim();
          if (!poCode || !Array.isArray(allocation.serialNumbers)) return;
          const serials = serialsByPo.get(poCode) ?? new Set<string>();
          allocation.serialNumbers.forEach((serialNumber) => {
            const normalizedSerial = serialNumber?.trim();
            if (normalizedSerial) serials.add(normalizedSerial);
          });
          if (serials.size > 0) serialsByPo.set(poCode, serials);
        });
        const serialSummary = Array.from(serialsByPo.entries())
          .map(([poCode, serials]) => `${poCode}: ${Array.from(serials).join(', ')}`)
          .join('\n');
        return {
          name: c['name'] as string ?? '',
          hospitalLabel: ((c['hospital'] as any)?.label ?? (c['hospital'] as any)?.name ?? '') as string,
          poCodes,
          serialSummary,
          picLabel,
          hardwareLabel: ((c['hardware'] as any)?.label ?? (c['hardware'] as any)?.name ?? '') as string,
          quantity: qty != null ? Number(String(qty)) : null,
          unitPrice: unit != null ? Number(String(unit)) : null,
          unitPriceNet: c['unitPriceNet'] != null ? Number(String(c['unitPriceNet'])) : null,
          totalPrice: total != null ? Number(String(total)) : null,
          commission: comm != null ? Number(String(comm)) : null,
          status: (c['status'] ?? '') as string,
          startDate: start ?? null,
          completionDate: completion ?? null,
          warrantyEndDate: warrantyEnd ?? null,
          bankName: (c['bankName'] ?? c['bank_name'] ?? '') as string,
          bankContactPerson: (c['bankContactPerson'] ?? c['bank_contact_person'] ?? '') as string,
          paymentStatus: (c['paymentStatus'] ?? c['payment_status'] ?? 'CHUA_THANH_TOAN') as string,
          deliveryStatus: (c['deliveryStatus'] ?? c['delivery_status'] ?? 'CHUA_GIAO') as BusinessItem['deliveryStatus'],
          deliveryDates: Array.isArray(c['deliveryDates']) ? c['deliveryDates'] as string[] : [],
          deliveries,
          paidAmount: c['paidAmount'] != null ? Number(String(c['paidAmount'])) : null,
          paymentDate: (c['paymentDate'] ?? c['payment_date'] ?? null) as string | null,
          implementationCompleted: Boolean(c['implementationCompleted']),
        };
      });

      if (allItems.length === 0) {
        hotToast.error('Không có dữ liệu để xuất');
        setExporting(false);
        return;
      }

      const workbook = new ExcelJS.Workbook();
      const worksheet = workbook.addWorksheet('Kinh doanh');
      const colCount = 17;

      // ── Title row ──
      const titleRow = worksheet.addRow(Array(colCount).fill(''));
      titleRow.height = 32;
      worksheet.mergeCells(1, 1, 1, colCount);
      const titleCell = titleRow.getCell(1);
      titleCell.value = 'BÁO CÁO KINH DOANH';
      titleCell.font = { bold: true, size: 14, color: { argb: 'FF1A237E' } };
      titleCell.alignment = { vertical: 'middle', horizontal: 'center' };
      titleCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE3F2FD' } };

      // ── Filter info row ──
      const filterParts: string[] = [];
      if (trimmedSearch) filterParts.push(`Tìm kiếm: "${trimmedSearch}"`);
      if (filterPicId) {
        const picName = businessPicOptionsState.find(p => p.id === filterPicId)?.label || String(filterPicId);
        filterParts.push(`Người phụ trách: ${picName}`);
      }
      if (filterStartFrom || filterStartTo) filterParts.push(`Thời gian: ${formatFilterDateLabel(filterStartFrom)} - ${formatFilterDateLabel(filterStartTo)}`);
      if (filterStatus && filterStatus !== 'ALL') {
        filterParts.push(`Trạng thái: ${statusLabel(filterStatus)}`);
      }
      if (filterPaymentStatus && filterPaymentStatus !== 'ALL') {
        const payLabel = filterPaymentStatus === 'THANH_TOAN_HET' ? 'Thanh toán hết' : filterPaymentStatus === 'DA_THANH_TOAN' ? 'Đã thanh toán' : 'Chưa thanh toán';
        filterParts.push(`Thanh toán: ${payLabel}`);
      }
      if (filterParts.length > 0) {
        const filterRow = worksheet.addRow(Array(colCount).fill(''));
        worksheet.mergeCells(worksheet.rowCount, 1, worksheet.rowCount, colCount);
        const fc = filterRow.getCell(1);
        fc.value = `Bộ lọc: ${filterParts.join(' | ')}`;
        fc.font = { italic: true, size: 10, color: { argb: 'FF666666' } };
        fc.alignment = { vertical: 'middle', horizontal: 'left' };
      }

      // Spacer
      worksheet.addRow([]);

      // ── Header row ──
      const headers = [
        'STT', 'Bệnh viện', 'Mã hợp đồng', 'Mã PO', 'Số seri', 'Người phụ trách', 'Phần cứng',
        'SL', 'Thanh toán', 'Trạng thái', 'Đơn giá', 'Tổng tiền',
        'Đã thanh toán', 'Tổng công nợ', 'Hoa hồng', 'Đơn vị tài trợ', 'Bảo hành đến',
      ];
      const headerRow = worksheet.addRow(headers);
      headerRow.height = 28;
      for (let col = 1; col <= colCount; col++) {
        const cell = headerRow.getCell(col);
        cell.font = { bold: true, size: 11, color: { argb: 'FFFFFFFF' } };
        cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1976D2' } };
        cell.border = { top: { style: 'thin' }, left: { style: 'thin' }, bottom: { style: 'thin' }, right: { style: 'thin' } };
      }

      // Column widths
      const widths = [6, 35, 18, 22, 36, 22, 20, 8, 18, 16, 18, 18, 18, 18, 18, 22, 16];
      widths.forEach((w, i) => { worksheet.getColumn(i + 1).width = w; });

      // ── Data rows ──
      allItems.forEach((item, index) => {
        const totalPrice = item.totalPrice ?? 0;
        const paid = typeof item.paidAmount === 'number' ? item.paidAmount : 0;
        const remaining = totalPrice - paid;

        const payLabel = item.paymentStatus === 'THANH_TOAN_HET'
          ? 'Thanh toán hết'
          : item.paymentStatus === 'DA_THANH_TOAN'
            ? 'Đã thanh toán'
            : 'Chưa thanh toán';

        const sLabel = statusLabel(item.status);

        const row = worksheet.addRow([
          index + 1,
          item.hospitalLabel,
          item.name,
          item.poCodes,
          item.serialSummary,
          item.picLabel,
          item.hardwareLabel,
          item.quantity ?? '',
          payLabel,
          sLabel,
          item.unitPrice ?? 0,
          totalPrice,
          paid,
          remaining,
          item.commission ?? 0,
          item.bankName,
          item.warrantyEndDate ? formatDateShort(item.warrantyEndDate) : '',
        ]);
        const serialVisualLines = item.serialSummary
          ? item.serialSummary.split('\n').reduce(
            (lineCount, line) => lineCount + Math.max(1, Math.ceil(line.length / 45)),
            0,
          )
          : 1;
        row.height = Math.max(22, serialVisualLines * 18);

        for (let col = 1; col <= colCount; col++) {
          const cell = row.getCell(col);
          cell.alignment = { vertical: 'middle', horizontal: col === 1 || col === 8 ? 'center' : 'left', wrapText: col === 2 || col === 4 || col === 5 };
          cell.border = {
            top: { style: 'thin', color: { argb: 'FFE0E0E0' } },
            left: { style: 'thin', color: { argb: 'FFE0E0E0' } },
            bottom: { style: 'thin', color: { argb: 'FFE0E0E0' } },
            right: { style: 'thin', color: { argb: 'FFE0E0E0' } },
          };
          if (index % 2 === 1) {
            cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF5F5F5' } };
          }
        }

        // Number format for currency columns (11=Đơn giá, 12=Thành tiền, 13=Đã TT, 14=Còn lại, 15=Hoa hồng)
        for (const colIdx of [11, 12, 13, 14, 15]) {
          row.getCell(colIdx).numFmt = '#,##0';
          row.getCell(colIdx).alignment = { vertical: 'middle', horizontal: 'right' };
        }

        // Color coding for status
        const statusCell = row.getCell(10);
        if (item.status === 'CONTRACTED') {
          statusCell.font = { color: { argb: 'FF16A34A' }, bold: true };
        } else if (item.status === 'CANCELLED') {
          statusCell.font = { color: { argb: 'FFDC2626' }, bold: true };
        } else {
          statusCell.font = { color: { argb: 'FF2563EB' } };
        }

        // Color coding for payment status
        const payCell = row.getCell(9);
        if (item.paymentStatus === 'THANH_TOAN_HET') {
          payCell.font = { color: { argb: 'FF059669' }, bold: true };
        } else if (item.paymentStatus === 'DA_THANH_TOAN') {
          payCell.font = { color: { argb: 'FF16A34A' } };
        } else {
          payCell.font = { color: { argb: 'FF9CA3AF' } };
        }
      });

      // ── Summary row ──
      worksheet.addRow([]);
      const summaryRow = worksheet.addRow([
        '', '', '', '', '', '', '', '', '',
        `Tổng: ${allItems.length} hợp đồng`, '',
        allItems.reduce((s, i) => s + (i.totalPrice ?? 0), 0),
        allItems.reduce((s, i) => s + (typeof i.paidAmount === 'number' ? i.paidAmount : 0), 0),
        allItems.reduce((s, i) => s + ((i.totalPrice ?? 0) - (typeof i.paidAmount === 'number' ? i.paidAmount : 0)), 0),
        allItems.reduce((s, i) => s + (i.commission ?? 0), 0),
        '', '',
      ]);
      summaryRow.height = 26;
      for (let col = 1; col <= colCount; col++) {
        const cell = summaryRow.getCell(col);
        cell.font = { bold: true, size: 11 };
        cell.border = { top: { style: 'medium' }, bottom: { style: 'medium' }, left: { style: 'thin' }, right: { style: 'thin' } };
      }
      for (const colIdx of [11, 12, 13, 14, 15]) {
        summaryRow.getCell(colIdx).numFmt = '#,##0';
        summaryRow.getCell(colIdx).alignment = { vertical: 'middle', horizontal: 'right' };
      }
      summaryRow.getCell(10).alignment = { vertical: 'middle', horizontal: 'right' };

      // ── Generate & download ──
      const buffer = await workbook.xlsx.writeBuffer();
      const blob = new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      const now = new Date();
      const dateStr = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getDate()).padStart(2, '0')}`;
      a.download = `kinh_doanh_${dateStr}.xlsx`;
      document.body.appendChild(a);
      a.click();
      window.URL.revokeObjectURL(url);
      document.body.removeChild(a);
      hotToast.success(`Xuất Excel thành công (${allItems.length} hợp đồng)`);
    } catch (e: any) {
      console.error('Export Excel error:', e);
      hotToast.error(e?.message || 'Xuất Excel thất bại');
    } finally {
      setExporting(false);
    }
  }

  // Helper functions để format số với dấu chấm phân cách hàng nghìn
  function formatNumber(value: number | ''): string {
    if (value === '' || value === null || value === undefined) return '';
    return value.toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  }

  function parseFormattedNumber(value: string): number | '' {
    // Loại bỏ dấu chấm phân cách hàng nghìn (chỉ giữ lại số)
    // Ví dụ: "1.000.000" -> "1000000", "7.000.000.000" -> "7000000000"
    const cleaned = value.replace(/\./g, '').replace(/[^\d]/g, '');
    if (cleaned === '' || cleaned === '0') return '';
    // Sử dụng parseInt thay vì parseFloat để tránh mất độ chính xác với số nguyên lớn
    const num = parseInt(cleaned, 10);
    return isNaN(num) ? '' : num;
  }

  // Helper function to clear field error when user changes value
  function clearFieldError(fieldName: string) {
    if (fieldErrors[fieldName]) {
      setFieldErrors((prev) => {
        const newErrors = { ...prev };
        delete newErrors[fieldName];
        return newErrors;
      });
    }
  }

  // Upload multiple files (Word/Excel)
  async function handleFileUpload(event: React.ChangeEvent<HTMLInputElement>) {
    const files = event.target.files;
    if (!files || files.length === 0) return;

    const allowedExtensions = ['.doc', '.docx', '.xls', '.xlsx'];
    const maxSize = 50 * 1024 * 1024; // 50MB per file

    // Validate all files first
    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      const fileExtension = file.name.substring(file.name.lastIndexOf('.')).toLowerCase();

      if (!allowedExtensions.includes(fileExtension)) {
        setToast({ message: `File "${file.name}": Chỉ hỗ trợ Word (.doc, .docx) hoặc Excel (.xls, .xlsx)`, type: 'error' });
        event.target.value = '';
        return;
      }

      if (file.size > maxSize) {
        setToast({ message: `File "${file.name}": Kích thước vượt quá 50MB`, type: 'error' });
        event.target.value = '';
        return;
      }
    }

    setUploadingFile(true);
    try {
      const API_ROOT = import.meta.env.VITE_API_URL || '';
      const token =
        localStorage.getItem('access_token') ||
        sessionStorage.getItem('access_token') ||
        localStorage.getItem('token');

      const newAttachments: Array<{ url: string; fileName: string }> = [];

      // Upload files one by one
      for (let i = 0; i < files.length; i++) {
        const file = files[i];
        const formData = new FormData();
        formData.append('file', file);

        const response = await fetch(`${API_ROOT}/api/v1/admin/business/upload-attachment`, {
          method: 'POST',
          headers: token
            ? {
              Authorization: `Bearer ${token}`,
            }
            : undefined,
          credentials: 'include',
          body: formData,
        });

        if (!response.ok) {
          const errorData = await response.json().catch(() => ({}));
          throw new Error(errorData.error || `Upload file "${file.name}" thất bại: ${response.status}`);
        }

        const data = await response.json();
        newAttachments.push({
          url: data.url,
          fileName: data.fileName || file.name,
        });
      }

      // Add new files to existing attachments
      setAttachments(prev => [...prev, ...newAttachments]);
      setToast({ message: `Upload thành công ${newAttachments.length} file`, type: 'success' });
    } catch (err: unknown) {
      console.error('Upload file error:', err);
      const errorMessage = err instanceof Error ? err.message : 'Lỗi upload file';
      setToast({ message: errorMessage, type: 'error' });
    } finally {
      setUploadingFile(false);
      event.target.value = ''; // Reset input
    }
  }

  // Remove attachment
  function handleRemoveAttachment(index: number) {
    setAttachments(prev => prev.filter((_, i) => i !== index));
  }

  // when status is changed in the modal, handle auto-complete for CONTRACTED
  async function handleStatusChange(e: React.ChangeEvent<HTMLSelectElement>) {
    const newStatus = e.target.value;
    setStatusValue(newStatus);
    if (newStatus === 'CONTRACTED') {
      const now = nowDateTimeLocal();
      setCompletionDateValue(now);
    }
  }

  async function confirmStatusTransition() {
    const submission = pendingSubmit;
    setStatusConfirmOpen(false);
    if (!submission) {
      setPendingSubmit(null);
      return;
    }
    setPendingSubmit(null);
    await submitBusiness(submission.payload, submission.isUpdate, submission.successMessage);
  }

  function cancelStatusTransition() {
    setPendingSubmit(null);
    setStatusConfirmOpen(false);
  }

  async function confirmCreate() {
    const submission = pendingCreateSubmit;
    setConfirmCreateOpen(false);
    if (!submission) {
      setPendingCreateSubmit(null);
      setHospitalNameForConfirm("");
      return;
    }
    setPendingCreateSubmit(null);
    const hospitalName = hospitalNameForConfirm;
    setHospitalNameForConfirm("");

    const requireConfirm = statusValue === 'CONTRACTED' && originalStatus !== 'CONTRACTED';
    if (requireConfirm && !statusConfirmOpen) {
      setPendingSubmit({ ...submission });
      setStatusConfirmOpen(true);
      return;
    }

    await submitBusiness(submission.payload, submission.isUpdate, submission.successMessage);
  }

  function cancelCreate() {
    setConfirmCreateOpen(false);
    setPendingCreateSubmit(null);
    setHospitalNameForConfirm("");
  }

  function statusLabel(status?: string | null) {
    if (!status) return '—';
    switch (status.toUpperCase()) {
      case 'CARING': return 'Đang chăm sóc';
      case 'CONTRACTED': return 'Ký hợp đồng';
      case 'CANCELLED': return 'Hủy';
      default: return status;
    }
  }

  function renderStatusBadge(status?: string | null) {
    const s = status ? status.toUpperCase() : '';
    let cls = 'bg-gray-100 text-gray-800';
    if (s === 'CARING') cls = 'bg-yellow-100 text-yellow-800';
    if (s === 'CONTRACTED') cls = 'bg-green-100 text-green-800';
    if (s === 'CANCELLED') cls = 'bg-red-100 text-red-800';
    return <span className={`inline-block px-3 py-1 rounded-full text-sm font-medium ${cls}`}>{statusLabel(status)}</span>;
  }

  // Kiểm tra trạng thái bảo hành dựa trên warrantyEndDate
  function getWarrantyStatus(warrantyEndDate?: string | null): 'expired' | 'expiring-soon' | null {
    if (!warrantyEndDate) return null;
    try {
      const endDate = new Date(warrantyEndDate);
      if (isNaN(endDate.getTime())) return null;

      // Normalize về đầu ngày (00:00:00) để so sánh chính xác theo ngày
      endDate.setHours(0, 0, 0, 0);

      const now = new Date();
      now.setHours(0, 0, 0, 0);

      const oneMonthFromNow = new Date();
      oneMonthFromNow.setMonth(oneMonthFromNow.getMonth() + 1);
      oneMonthFromNow.setHours(0, 0, 0, 0);

      // Hết hạn: đã đến hoặc quá ngày hết hạn (cùng ngày hoặc quá ngày)
      if (endDate <= now) {
        return 'expired';
      }

      // Sắp hết hạn: trong vòng 1 tháng tới (còn <= 30 ngày)
      if (endDate <= oneMonthFromNow) {
        return 'expiring-soon';
      }

      return null;
    } catch {
      return null;
    }
  }

  // Render badge trạng thái bảo hành
  function renderWarrantyStatusBadge(warrantyEndDate?: string | null) {
    const status = getWarrantyStatus(warrantyEndDate);
    if (!status) return null;

    if (status === 'expired') {
      return (
        <span className="inline-block px-3 py-1 rounded-full text-sm font-medium bg-red-100 text-red-800">
          Hết hạn bảo hành
        </span>
      );
    }

    if (status === 'expiring-soon') {
      return (
        <span className="inline-block px-3 py-1 rounded-full text-sm font-medium bg-orange-100 text-orange-800">
          Sắp hết hạn bảo hành
        </span>
      );
    }

    return null;
  }

  // formatting helpers removed (unused) to satisfy strict TypeScript noUnusedLocals

  async function openEditModal(id: number) {
    try {
      const res = await getBusinessById(id);
      setEditingId(id);
      setName(res.name ?? '');
      setSelectedHospitalId(res.hospital?.id ?? null);
      // Set hospital search input to the selected hospital label
      setHospitalSearchInput(res.hospital?.label ?? '');
      setHospitalDropdownOpen(false);
      setSelectedPicId(res.picUser?.id ?? null);
      setPicDropdownOpen(false);
      setPicSearchInput('');
      if (res.picUser?.id != null) {
        setBusinessPicOptionsState((prev) => {
          const exists = prev.some((opt) => opt.id === res.picUser?.id);
          if (exists) return prev;
          return [
            ...prev,
            {
              id: res.picUser.id,
              label: res.picUser.label ?? res.picUser.fullname ?? res.picUser.email ?? `User #${res.picUser.id}`,
              subLabel: res.picUser.subLabel ?? res.picUser.email ?? undefined,
            },
          ];
        });
      }
      // support older API that may use finishDate as the key
      const remoteCompletion = (res.completionDate ?? ((res as unknown as Record<string, unknown>).finishDate as string | undefined)) as string | undefined | null;
      if (res.hospital?.id) {
        // use the auth/hospitals endpoint (works for non-superadmin roles too)
        api.get(`/api/v1/auth/hospitals/${res.hospital.id}`).then(r => {
          const d = r.data || {};
          const phone = d.contactNumber || d.contact_number || d.contactPhone || d.contact_phone || null;
          setSelectedHospitalPhone(phone);
        }).catch(() => setSelectedHospitalPhone(null));
      } else setSelectedHospitalPhone(null);
      const remoteStatus = (res.status as string | undefined) ?? 'CARING';
      setStatusValue(remoteStatus);
      setOriginalStatus(remoteStatus);
      setSelectedHardwareId(res.hardware?.id ?? null);
      const remoteStart = (res.startDate ?? (res as unknown as Record<string, unknown>)['start_date'] ?? (res as unknown as Record<string, unknown>)['startDateTime']) as string | undefined | null;
      setStartDateValue(remoteStart ? (remoteStart.length === 16 ? remoteStart : remoteStart.substring(0, 16)) : '');
      setCompletionDateValue(remoteCompletion ? (remoteCompletion.length === 16 ? remoteCompletion : remoteCompletion.substring(0, 16)) : '');
      const remoteWarrantyStart = ((res as Record<string, unknown>)['warrantyStartDate'] as string | undefined | null)
        ?? ((res as Record<string, unknown>)['warranty_start_date'] as string | undefined | null);
      const remoteWarrantyEnd = (res.warrantyEndDate ?? (res as Record<string, unknown>)['warranty_end_date']) as string | undefined | null;
      const normalizedWarrantyStart = remoteWarrantyStart ? (remoteWarrantyStart.length === 16 ? remoteWarrantyStart : remoteWarrantyStart.substring(0, 16)) : '';
      const normalizedWarrantyEnd = remoteWarrantyEnd ? (remoteWarrantyEnd.length === 16 ? remoteWarrantyEnd : remoteWarrantyEnd.substring(0, 16)) : '';
      setWarrantyEnabled(Boolean(normalizedWarrantyStart || normalizedWarrantyEnd));
      setWarrantyStartDateValue(normalizedWarrantyStart);
      setWarrantyEndDateValue(normalizedWarrantyEnd);
      // Reset flag khi load dữ liệu edit (ngày kết thúc từ server không phải chỉnh sửa thủ công)
      setIsWarrantyEndDateManuallyEdited(false);
      // Reset duration khi load data (người dùng có thể nhập lại nếu muốn)
      setWarrantyDuration('');
      // Load commission directly as amount
      if (res.commission != null) {
        setCommission(Number(res.commission));
        setCommissionDisplay(formatNumber(Number(res.commission)));
      } else {
        setCommission('');
        setCommissionDisplay('');
      }
      setQuantity(res.quantity != null ? Number(String(res.quantity)) : 0);
      setTotalContractValue(res.totalPrice != null ? Number(res.totalPrice) : '');
      // Load unitPrice từ response (có thể khác với giá mặc định từ phần cứng)
      if (res.unitPrice != null) {
        setUnitPrice(Number(res.unitPrice));
      } else {
        setUnitPrice('');
      }
      // Load unitPriceNet từ response
      if (res.unitPriceNet != null) {
        setUnitPriceNet(Number(res.unitPriceNet));
      } else {
        setUnitPriceNet('');
      }
      // fetch price từ phần cứng để hiển thị giá mặc định
      if (res.hardware?.id) {
        try {
          const hw = await getHardwareById(res.hardware.id);
          setSelectedHardwarePrice(hw && hw.price != null ? Number(hw.price) : null);
        } catch {
          setSelectedHardwarePrice(null);
        }
      } else setSelectedHardwarePrice(null);
      setBankName(res.bankName ?? '');
      setBankContactPerson(res.bankContactPerson ?? '');
      // Load payment status
      const remotePaymentStatus = (res.paymentStatus ?? (res as any).payment_status ?? 'CHUA_THANH_TOAN') as 'CHUA_THANH_TOAN' | 'DA_THANH_TOAN' | 'THANH_TOAN_HET';
      setPaymentStatusValue(remotePaymentStatus);
      if (res.paidAmount != null) {
        setPaidAmount(Number(res.paidAmount));
        setPaidAmountDisplay(formatNumber(Number(res.paidAmount)));
      } else {
        setPaidAmount('');
        setPaidAmountDisplay('');
      }
      const paymentDateRaw = (res as any).paymentDate ?? (res as any).payment_date ?? null;
      if (paymentDateRaw && typeof paymentDateRaw === 'string') {
        const normalized = paymentDateRaw.replace(' ', 'T');
        setPaymentDateValue(normalized.length >= 16 ? normalized.substring(0, 16) : normalized);
      } else {
        setPaymentDateValue('');
      }
      const remoteInstallments = Array.isArray((res as BusinessItem).paymentInstallments)
        ? (res as BusinessItem).paymentInstallments!
        : [];
      if (remoteInstallments.length) {
        setPaymentInstallments(remoteInstallments.slice(0, 7).map((item) => {
          const amount = Number(item.amount);
          const normalizedDate = String(item.paymentDate || '').replace(' ', 'T');
          return {
            amount,
            amountDisplay: formatNumber(amount),
            paymentDate: normalizedDate.length >= 16 ? normalizedDate.substring(0, 16) : normalizedDate,
          };
        }));
      } else if (remotePaymentStatus === 'DA_THANH_TOAN' && res.paidAmount != null) {
        const legacyDate = typeof paymentDateRaw === 'string' ? paymentDateRaw.replace(' ', 'T').substring(0, 16) : '';
        setPaymentInstallments([{ amount: Number(res.paidAmount), amountDisplay: formatNumber(Number(res.paidAmount)), paymentDate: legacyDate }]);
      } else {
        setPaymentInstallments([]);
      }
      setNotes(res.notes ?? '');
      setAttachments(Array.isArray(res.attachments) ? res.attachments : []);
      setFieldErrors({});
      setPendingSubmit(null);
      setStatusConfirmOpen(false);
      setLastEdited('price');
      setShowModal(true);
    } catch (e) { console.error(e); setToast({ message: 'Không thể load mục để sửa', type: 'error' }); }
  }

  function handleDelete(id: number) {
    if (deletingId === null) setPendingDelete({ id });
  }

  async function confirmDelete() {
    if (!pendingDelete || deletingId !== null) return;
    const { id, contract } = pendingDelete;
    setPendingDelete(null);
    setDeletingId(id);
    try {
      if (contract) {
        await deleteBusinessContract(id, canManage);
        if (contractPage > 0 && contractRows.length === 1) setContractPage((page) => page - 1);
        setReloadKey((key) => key + 1);
      } else {
        await deleteBusiness(id, canManage);
        await loadList();
      }
      setToast({ message: contract ? 'Đã xóa hợp đồng và các phân bổ' : 'Đã xóa', type: 'success' });
    } catch (error: any) {
      setToast({ message: error?.response?.data?.message || 'Xóa thất bại', type: 'error' });
    } finally {
      setDeletingId(null);
    }
  }

  function cancelDelete() {
    setPendingDelete(null);
  }

  // auto dismiss toasts
  React.useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 3000);
    return () => clearTimeout(t);
  }, [toast]);

  function openView(item: BusinessItem) { setViewItem(item); }
  function closeView() { setViewItem(null); }

  // Component Filter Person In Charge với search và scroll
  function FilterPersonInChargeSelect({
    value,
    onChange,
    options,
  }: {
    value: string;
    onChange: (v: string) => void;
    options: ITUserOption[];
  }) {
    const [openBox, setOpenBox] = useState(false);
    const [searchQuery, setSearchQuery] = useState("");
    const [highlight, setHighlight] = useState(-1);
    const inputRef = React.useRef<HTMLDivElement>(null);
    const dropdownRef = React.useRef<HTMLDivElement>(null);

    const filteredOptions = React.useMemo(() => {
      if (!searchQuery.trim()) return options;
      const q = searchQuery.toLowerCase().trim();
      return options.filter(
        (u) =>
          u.name.toLowerCase().includes(q) ||
          u.phone?.includes(q)
      );
    }, [options, searchQuery]);

    const displayOptions = filteredOptions.slice(0, 7);
    const hasMore = filteredOptions.length > 7;
    const selectedUser = options.find((u) => String(u.id) === value);

    React.useEffect(() => {
      const handleClickOutside = (e: MouseEvent) => {
        if (
          dropdownRef.current &&
          !dropdownRef.current.contains(e.target as Node) &&
          inputRef.current &&
          !inputRef.current.contains(e.target as Node)
        ) {
          setOpenBox(false);
          setSearchQuery("");
        }
      };
      if (openBox) {
        document.addEventListener("mousedown", handleClickOutside);
        return () => document.removeEventListener("mousedown", handleClickOutside);
      }
    }, [openBox]);

    return (
      <div className="relative min-w-[200px]">
        <div
          ref={inputRef}
          className="rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm cursor-pointer focus-within:ring-1 focus-within:ring-[#4693FF] focus-within:border-[#4693FF]"
          onClick={() => {
            setOpenBox(!openBox);
          }}
        >
          {openBox ? (
            <input
              type="text"
              className="w-full outline-none bg-transparent"
              placeholder="Tìm kiếm người phụ trách..."
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setHighlight(-1);
              }}
              onKeyDown={(e) => {
                if (e.key === "ArrowDown") {
                  e.preventDefault();
                  setHighlight((h) => Math.min(h + 1, displayOptions.length - 1));
                } else if (e.key === "ArrowUp") {
                  e.preventDefault();
                  setHighlight((h) => Math.max(h - 1, 0));
                } else if (e.key === "Enter") {
                  e.preventDefault();
                  if (highlight >= 0 && displayOptions[highlight]) {
                    onChange(String(displayOptions[highlight].id));
                    setOpenBox(false);
                    setSearchQuery("");
                  }
                } else if (e.key === "Escape") {
                  setOpenBox(false);
                  setSearchQuery("");
                }
              }}
              onClick={(e) => e.stopPropagation()}
              autoFocus
            />
          ) : (
            <div className="flex items-center justify-between">
              <span className={value ? "text-gray-900" : "text-gray-500"}>
                {selectedUser ? selectedUser.name : "Tất cả người phụ trách"}
              </span>
              <svg className={`w-4 h-4 transition-transform ${openBox ? 'rotate-180' : ''}`} fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
              </svg>
            </div>
          )}
        </div>
        {openBox && (
          <div
            ref={dropdownRef}
            className="absolute z-50 mt-1 w-full rounded-xl border border-gray-200 bg-white shadow-lg"
            style={{ maxHeight: "200px", overflowY: "auto" }}
          >
            {filteredOptions.length === 0 ? (
              <div className="px-3 py-2 text-sm text-gray-500">Không có kết quả</div>
            ) : (
              <>
                {/* Option "Tất cả" */}
                <div
                  className={`px-3 py-2 text-sm cursor-pointer hover:bg-gray-100 border-b border-gray-100 ${!value ? "bg-blue-50" : ""
                    }`}
                  onMouseDown={(e) => {
                    e.preventDefault();
                    onChange("");
                    setOpenBox(false);
                    setSearchQuery("");
                  }}
                >
                  <div className="font-medium text-gray-800">Tất cả người phụ trách</div>
                </div>
                {displayOptions.map((opt, idx) => (
                  <div
                    key={opt.id}
                    className={`px-3 py-2 text-sm cursor-pointer hover:bg-gray-100 ${idx === highlight ? "bg-gray-100" : ""
                      } ${String(opt.id) === value ? "bg-blue-50" : ""}`}
                    onMouseEnter={() => setHighlight(idx)}
                    onMouseDown={(e) => {
                      e.preventDefault();
                      onChange(String(opt.id));
                      setOpenBox(false);
                      setSearchQuery("");
                    }}
                  >
                    <div className="font-medium text-gray-800">{opt.name}</div>
                    {opt.phone && (
                      <div className="text-xs text-gray-500">
                        {opt.phone}
                      </div>
                    )}
                  </div>
                ))}
                {hasMore && (
                  <div className="px-3 py-2 text-xs text-gray-400 border-t border-gray-100">
                    Và {filteredOptions.length - 7} kết quả khác... (cuộn để xem)
                  </div>
                )}
                {filteredOptions.length > 7 &&
                  filteredOptions.slice(7).map((opt, idx) => (
                    <div
                      key={opt.id}
                      className={`px-3 py-2 text-sm cursor-pointer hover:bg-gray-100 ${idx + 7 === highlight ? "bg-gray-100" : ""
                        } ${String(opt.id) === value ? "bg-blue-50" : ""}`}
                      onMouseEnter={() => setHighlight(idx + 7)}
                      onMouseDown={(e) => {
                        e.preventDefault();
                        onChange(String(opt.id));
                        setOpenBox(false);
                        setSearchQuery("");
                      }}
                    >
                      <div className="font-medium text-gray-800">{opt.name}</div>
                      {opt.phone && (
                        <div className="text-xs text-gray-500">
                          {opt.phone}
                        </div>
                      )}
                    </div>
                  ))}
              </>
            )}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className=" relative">
      {/* Toasts */}
      {toast && (
        <div className="fixed top-6 right-6 z-50">
          <div
            className={`flex min-w-[220px] items-center gap-3 rounded-2xl border px-4 py-3 shadow-lg bg-white ${toast.type === 'success' ? 'border-green-200' : 'border-red-200'
              }`}
          >
            <span
              className={`flex h-9 w-9 items-center justify-center rounded-full ${toast.type === 'success' ? 'bg-green-100 text-green-600' : 'bg-red-100 text-red-600'
                }`}
            >
              {toast.type === 'success' ? <FiCheckCircle size={20} /> : <FiXCircle size={20} />}
            </span>
            <span className="text-sm font-medium text-gray-900">{toast.message}</span>
          </div>
        </div>
      )}

      {statusConfirmOpen && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center p-4 backdrop-blur-sm"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) cancelStatusTransition();
          }}
        >
          <div className="absolute inset-0 bg-black/40" />
          <div className="relative w-full max-w-md rounded-xl bg-white p-6 shadow-xl">
            <h3 className="text-lg font-semibold text-blue-800">Xác nhận chuyển trạng thái</h3>
            <p className="mt-3 text-sm text-red-600">
              Bạn có muốn chuyển trạng thái sang ký hợp đồng và chuyển sang phòng triển khai không?
            </p>
            <div className="mt-6 flex justify-end gap-3">
              <button
                type="button"
                onClick={cancelStatusTransition}
                className="px-4 py-2 rounded-lg border border-gray-300 text-sm font-medium text-gray-700 hover:bg-gray-50 transition"
              >
                Hủy
              </button>
              <button
                type="button"
                onClick={confirmStatusTransition}
                className="px-4 py-2 rounded-lg bg-blue-600 text-sm font-semibold text-white hover:bg-blue-700 transition shadow-sm"
              >
                Xác nhận
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Confirm Create Modal */}
      <AnimatePresence>
        {confirmCreateOpen && pendingCreateSubmit && (
          <div className="fixed inset-0 z-[110] flex items-center justify-center p-4 backdrop-blur-sm">
            <div className="absolute inset-0 bg-black/50" onClick={cancelCreate} />
            <motion.div
              initial={{ opacity: 0, y: 20, scale: 0.95 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 20, scale: 0.95 }}
              className="relative z-[111] w-full max-w-md rounded-2xl bg-white shadow-2xl border border-gray-200"
            >
              <div className="p-6">
                <div className="flex items-start gap-4 mb-4">
                  <div className="flex-shrink-0 w-12 h-12 rounded-full flex items-center justify-center bg-orange-100">
                    <svg className="w-6 h-6 text-orange-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
                    </svg>
                  </div>
                  <div className="flex-1">
                    <h3 className="text-lg font-bold text-gray-900 mb-1">
                      Xác nhận tạo hợp đồng mới
                    </h3>
                    <div className="mt-3 p-3 bg-orange-50 border border-orange-200 rounded-lg">
                      <p className="text-sm text-orange-700">
                        Bệnh viện <span className="font-bold">"{hospitalNameForConfirm}"</span> đã có hợp đồng kinh doanh. Bạn có muốn tạo thêm hợp đồng mới không?
                      </p>
                    </div>
                  </div>
                </div>

                <div className="flex items-center justify-end gap-3 mt-6">
                  <button
                    type="button"
                    onClick={cancelCreate}
                    className="px-4 py-2 rounded-lg text-sm font-medium text-gray-700 bg-white border border-gray-300 hover:bg-gray-50 transition"
                  >
                    Hủy
                  </button>
                  <button
                    type="button"
                    onClick={confirmCreate}
                    className="px-4 py-2 rounded-lg text-sm font-medium text-white bg-orange-600 hover:bg-orange-700 transition"
                  >
                    Tạo mới
                  </button>
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Confirm Delete Modal */}
      <AnimatePresence>
        {pendingDelete && (
          <div className="fixed inset-0 z-[110] flex items-center justify-center p-4 backdrop-blur-sm">
            <div className="absolute inset-0 bg-black/50" onClick={cancelDelete} />
            <motion.div
              initial={{ opacity: 0, y: 20, scale: 0.95 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 20, scale: 0.95 }}
              className="relative z-[111] w-full max-w-md rounded-2xl bg-white shadow-2xl border border-gray-200"
            >
              <div className="p-6">
                <div className="flex items-start gap-4 mb-4">
                  <div className="flex-shrink-0 w-12 h-12 rounded-full flex items-center justify-center bg-red-100">
                    <svg className="w-6 h-6 text-red-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
                    </svg>
                  </div>
                  <div className="flex-1">
                    <h3 className="text-lg font-bold text-gray-900 mb-1">
                      Xác nhận xóa hợp đồng kinh doanh
                    </h3>
                    <div className="mt-3 p-3 bg-red-50 border border-red-200 rounded-lg">
                      <p className="text-sm text-red-700">
                        {pendingDelete.contract
                          ? `Xóa hợp đồng ${pendingDelete.contract.contractCode || pendingDelete.id} cùng tất cả phân bổ bệnh viện và lịch sử thanh toán của hợp đồng? Hành động này không thể hoàn tác.`
                          : 'Bạn có chắc chắn muốn xóa hợp đồng kinh doanh này? Hành động này không thể hoàn tác.'}
                      </p>
                    </div>
                  </div>
                </div>

                <div className="flex items-center justify-end gap-3 mt-6">
                  <button
                    type="button"
                    onClick={cancelDelete}
                    className="px-4 py-2 rounded-lg text-sm font-medium text-gray-700 bg-white border border-gray-300 hover:bg-gray-50 transition"
                    disabled={deletingId !== null}
                  >
                    Hủy
                  </button>
                  <button
                    type="button"
                    onClick={confirmDelete}
                    disabled={deletingId !== null}
                    className="px-4 py-2 rounded-lg text-sm font-medium text-white bg-red-600 hover:bg-red-700 transition disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    {deletingId !== null ? "Đang xóa..." : "Xóa"}
                  </button>
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
      {/* Page background simplified to white (no animated gradient) */}

      {contractModalOpen && <div className="fixed inset-0 z-[120] flex items-center justify-center bg-black/50 p-3" onMouseDown={(event) => { if (event.target === event.currentTarget && !contractSaving) setContractModalOpen(false); }}>
        <form onSubmit={submitNewContract} className="flex max-h-[94vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl">
          <div className="border-b px-6 py-4"><h2 className="text-xl font-semibold">{contractEditingId ? 'Sửa hợp đồng' : 'Tạo hợp đồng'}</h2><p className="mt-1 text-sm text-gray-500">{contractEditingId ? 'Cập nhật thông tin chung, phân bổ và lịch thanh toán của hợp đồng.' : 'Hợp đồng mới bắt đầu ở trạng thái Đang chăm sóc. Mỗi dòng dưới đây là một phân bổ cho bệnh viện.'}</p></div>
          <div className="flex-1 space-y-5 overflow-y-auto p-6">
            <div className="grid gap-4 md:grid-cols-2">
              <label className="text-sm font-medium">Mã hợp đồng<input required value={contractCode} onChange={(event) => setContractCode(event.target.value)} className="mt-1 w-full rounded-lg border px-3 py-2" /></label>
              <label className="text-sm font-medium">Bên ký hợp đồng<select value={contractPartyType} onChange={(event) => { const type = event.target.value as 'HOSPITAL' | 'SPONSOR'; setContractPartyType(type); if (type === 'HOSPITAL') { const id = contractSignerHospitalId || contractAllocations[0]?.hospitalId || ''; const hospital = hospitalOptions.find((item) => item.id === id); setContractAllocations((rows) => [{ ...rows[0], hospitalId: id, hospitalSearch: hospital?.label || rows[0]?.hospitalSearch || '' }]); } }} className="mt-1 w-full rounded-lg border px-3 py-2"><option value="HOSPITAL">Bệnh viện</option><option value="SPONSOR">Đơn vị tài trợ</option></select></label>
              {contractPartyType === 'HOSPITAL' ? <label className="text-sm font-medium">Bệnh viện ký<select required value={contractSignerHospitalId} onChange={(event) => { const id = event.target.value ? Number(event.target.value) : ''; const hospital = hospitalOptions.find((item) => item.id === id); setContractSignerHospitalId(id); setContractAllocations((rows) => [{ ...rows[0], hospitalId: id, hospitalSearch: hospital?.label || '' }]); }} className="mt-1 w-full rounded-lg border px-3 py-2"><option value="">— Chọn bệnh viện —</option>{hospitalOptions.map((hospital) => <option key={hospital.id} value={hospital.id}>{hospital.label}</option>)}</select></label> : <label className="text-sm font-medium">Tên đơn vị tài trợ<input required value={contractSponsorName} onChange={(event) => setContractSponsorName(event.target.value)} placeholder="Ví dụ: Techcombank" className="mt-1 w-full rounded-lg border px-3 py-2" /></label>}
              {contractPartyType === 'SPONSOR' && <label className="text-sm font-medium">Người liên hệ bên ký<input value={contractSignerContact} onChange={(event) => setContractSignerContact(event.target.value)} className="mt-1 w-full rounded-lg border px-3 py-2" /></label>}
              <label className="text-sm font-medium">Người phụ trách<select value={contractPicUserId} onChange={(event) => setContractPicUserId(event.target.value ? Number(event.target.value) : '')} className="mt-1 w-full rounded-lg border px-3 py-2"><option value="">— Chưa chọn —</option>{businessPicOptionsState.map((pic) => <option key={pic.id} value={pic.id}>{pic.label}</option>)}</select></label>
              <label className="text-sm font-medium">Ngày bắt đầu<input type="datetime-local" value={contractStartDate} onChange={(event) => setContractStartDate(event.target.value)} className="mt-1 w-full rounded-lg border px-3 py-2" /></label>
              <label className="text-sm font-medium">Ngày ký hợp đồng<input type="datetime-local" value={contractCompletionDate} onChange={(event) => setContractCompletionDate(event.target.value)} className="mt-1 w-full rounded-lg border px-3 py-2" /></label>
              <label className="text-sm font-medium">Hạn hợp đồng<input type="datetime-local" value={contractDeadline} onChange={(event) => setContractDeadline(event.target.value)} className="mt-1 w-full rounded-lg border px-3 py-2" /></label>
              {(contractPartyType === 'SPONSOR' || contractEditingId) && <label className="text-sm font-medium">Tổng tiền hợp đồng<input type="number" min="0" step="0.01" required={contractPartyType === 'SPONSOR'} value={contractTotalPrice} onChange={(event) => setContractTotalPrice(event.target.value ? Number(event.target.value) : '')} className="mt-1 w-full rounded-lg border px-3 py-2" /></label>}
            </div>
            <div>
              <div className="mb-3 flex items-center justify-between"><h3 className="font-semibold">Phân bổ bệnh viện</h3>{contractPartyType === 'SPONSOR' && <button type="button" onClick={() => setContractAllocations((rows) => [...rows, emptyContractAllocation()])} className="rounded-lg border border-blue-200 px-3 py-1.5 text-sm text-blue-700">+ Thêm bệnh viện</button>}</div>
              <div className="space-y-3">{contractAllocations.map((row, index) => <div key={index} className="rounded-xl border border-gray-200 bg-gray-50 p-4">
                <div className="mb-3 flex items-center justify-between"><span className="text-sm font-semibold">Bệnh viện #{index + 1}</span>{contractPartyType === 'SPONSOR' && contractAllocations.length > 1 && <button type="button" onClick={() => setContractAllocations((rows) => rows.filter((_, rowIndex) => rowIndex !== index))} className="text-sm text-red-600">Xóa dòng</button>}</div>
                <div className="grid gap-3 md:grid-cols-3">
                  <div className="relative text-xs font-medium text-gray-600">Bệnh viện
                    <input required disabled={contractPartyType === 'HOSPITAL'} autoComplete="off" value={contractPartyType === 'HOSPITAL' ? hospitalOptions.find((hospital) => hospital.id === row.hospitalId)?.label || row.hospitalSearch : row.hospitalSearch} onChange={(event) => { void searchContractAllocationHospitals(row.draftId, event.target.value); }} onFocus={() => {
                      if (contractPartyType === 'HOSPITAL') return;
                      setContractHospitalDropdownOpen((open) => ({ ...open, [row.draftId]: true }));
                      if (row.hospitalSearch.trim().length >= 2) void searchHospitals(row.hospitalSearch.trim()).then((hospitals) => setContractHospitalOptions((options) => ({ ...options, [row.draftId]: hospitals || [] }))).catch(() => setContractHospitalOptions((options) => ({ ...options, [row.draftId]: [] })));
                    }} placeholder="Tìm kiếm bệnh viện..." className="mt-1 w-full rounded border bg-white px-2.5 py-2 text-sm font-normal disabled:bg-gray-100" />
                    {contractPartyType !== 'HOSPITAL' && contractHospitalDropdownOpen[row.draftId] && <div className="absolute left-0 right-0 top-full z-30 mt-1 max-h-52 overflow-y-auto rounded-md border bg-white py-1 shadow-lg">
                      {row.hospitalSearch.trim().length < 2 ? <div className="px-3 py-2 text-xs text-gray-500">Nhập ít nhất 2 ký tự để tìm viện</div> : (contractHospitalOptions[row.draftId] || []).length > 0 ? (contractHospitalOptions[row.draftId] || []).map((hospital) => <button key={hospital.id} type="button" onMouseDown={(event) => event.preventDefault()} onClick={() => selectContractAllocationHospital(row.draftId, hospital)} className="block w-full px-3 py-2 text-left text-sm text-gray-800 hover:bg-blue-50">{hospital.label}</button>) : <div className="px-3 py-2 text-xs text-gray-500">Không tìm thấy bệnh viện</div>}
                    </div>}
                  </div>
                  <label className="text-xs font-medium text-gray-600">Phần cứng<select required value={row.hardwareId} onChange={(event) => setContractAllocations((rows) => rows.map((item, rowIndex) => rowIndex === index ? { ...item, hardwareId: event.target.value ? Number(event.target.value) : '' } : item))} className="mt-1 w-full rounded border bg-white px-2.5 py-2 text-sm"><option value="">— Chọn phần cứng —</option>{hardwareOptions.map((hardware) => <option key={hardware.id} value={hardware.id}>{hardware.label}</option>)}</select></label>
                  <label className="text-xs font-medium text-gray-600">Số lượng cây<input required type="number" min="1" value={row.quantity} onChange={(event) => setContractAllocations((rows) => rows.map((item, rowIndex) => rowIndex === index ? { ...item, quantity: event.target.value ? Number(event.target.value) : '' } : item))} className="mt-1 w-full rounded border px-2.5 py-2 text-sm" /></label>
                  {contractPartyType === 'SPONSOR' ? <div className="text-xs font-medium text-gray-600">Đơn giá bình quân/kiosk<div className="mt-1 rounded border bg-white px-2.5 py-2 text-sm">{contractAverageUnitPrice.toLocaleString('vi-VN', { maximumFractionDigits: 2 })} ₫</div></div> : <label className="text-xs font-medium text-gray-600">Đơn giá<input type="number" min="0" value={row.unitPrice} onChange={(event) => setContractAllocations((rows) => rows.map((item, rowIndex) => rowIndex === index ? { ...item, unitPrice: event.target.value ? Number(event.target.value) : '' } : item))} className="mt-1 w-full rounded border px-2.5 py-2 text-sm" /></label>}
                  <label className="text-xs font-medium text-gray-600">Đơn giá sau chiết khấu<input type="number" min="0" value={row.unitPriceNet} onChange={(event) => setContractAllocations((rows) => rows.map((item, rowIndex) => rowIndex === index ? { ...item, unitPriceNet: event.target.value ? Number(event.target.value) : '' } : item))} className="mt-1 w-full rounded border px-2.5 py-2 text-sm" /></label>
                </div><div className="mt-2 flex flex-wrap items-center gap-3 text-xs"><label className="inline-flex items-center gap-2"><input type="checkbox" checked={row.hasWarranty} onChange={(event) => setContractAllocations((rows) => rows.map((item, rowIndex) => rowIndex === index ? { ...item, hasWarranty: event.target.checked } : item))} />Có bảo hành</label>{row.hasWarranty && <><input aria-label="Ngày bắt đầu bảo hành" type="datetime-local" value={row.warrantyStartDate} onChange={(event) => setContractAllocations((rows) => rows.map((item, rowIndex) => rowIndex === index ? { ...item, warrantyStartDate: event.target.value } : item))} className="rounded border px-2 py-1" /><input aria-label="Ngày kết thúc bảo hành" type="datetime-local" value={row.warrantyEndDate} onChange={(event) => setContractAllocations((rows) => rows.map((item, rowIndex) => rowIndex === index ? { ...item, warrantyEndDate: event.target.value } : item))} className="rounded border px-2 py-1" /></>}</div><div className="mt-2 text-right text-xs text-gray-500">Thành tiền dòng: {(contractAllocationValues[index] || 0).toLocaleString('vi-VN')} ₫</div>
              </div>)}</div>
              <div className="mt-3 flex flex-wrap justify-end gap-x-6 gap-y-1 rounded-lg bg-blue-50 px-4 py-3 text-sm"><span>Tổng số lượng phân bổ: <b>{contractAllocationQuantity}</b></span><span>Tổng giá trị hợp đồng: <b>{contractAllocationValue.toLocaleString('vi-VN')} ₫</b></span></div>
            </div>
            <div className="rounded-xl border p-4"><div className="mb-3 flex flex-wrap items-center justify-between gap-3"><h3 className="font-semibold">Thanh toán của hợp đồng</h3><select value={contractPaymentStatus} onChange={(event) => { const value = event.target.value as typeof contractPaymentStatus; setContractPaymentStatus(value); if (value === 'CHUA_THANH_TOAN') setContractPayments([]); else if (!contractPayments.length) setContractPayments([{ amount: '', amountDisplay: '', paymentDate: '' }]); }} className="rounded border px-3 py-2 text-sm"><option value="CHUA_THANH_TOAN">Chưa thanh toán</option><option value="DA_THANH_TOAN">Đã thanh toán một phần</option><option value="THANH_TOAN_HET">Đã thanh toán hết</option></select></div>
              {contractPaymentStatus !== 'CHUA_THANH_TOAN' && <div className="space-y-2">{contractPayments.map((payment, index) => <div key={index} className="grid gap-2 sm:grid-cols-[1fr_1fr_auto]"><input type="text" inputMode="numeric" placeholder={`Số tiền lần ${index + 1}`} value={payment.amountDisplay} onChange={(event) => { const amount = parseFormattedNumber(event.target.value); setContractPayments((rows) => rows.map((item, rowIndex) => rowIndex === index ? { ...item, amount, amountDisplay: amount === '' ? '' : formatNumber(amount) } : item)); }} className="rounded border px-3 py-2 text-sm" /><input type="datetime-local" value={payment.paymentDate} onChange={(event) => setContractPayments((rows) => rows.map((item, rowIndex) => rowIndex === index ? { ...item, paymentDate: event.target.value } : item))} className="rounded border px-3 py-2 text-sm" />{contractPayments.length > 1 && <button type="button" onClick={() => setContractPayments((rows) => rows.filter((_, rowIndex) => rowIndex !== index))} className="px-2 text-sm text-red-600">Xóa</button>}</div>)}{contractPayments.length < 7 && <button type="button" onClick={() => setContractPayments((rows) => [...rows, { amount: '', amountDisplay: '', paymentDate: '' }])} className="text-sm text-blue-700">+ Thêm lần thanh toán</button>}<p className="text-xs text-gray-500">Đã nhập: {contractPaymentTotal.toLocaleString('vi-VN')} ₫ / {contractAllocationValue.toLocaleString('vi-VN')} ₫</p></div>}
            </div>
            <label className="block text-sm font-medium">Ghi chú<textarea rows={2} value={contractNotes} onChange={(event) => setContractNotes(event.target.value)} className="mt-1 w-full rounded-lg border px-3 py-2" /></label>
          </div>
          <div className="flex justify-end gap-3 border-t bg-gray-50 px-6 py-4"><button type="button" disabled={contractSaving} onClick={() => { setContractModalOpen(false); setContractEditingId(null); }} className="rounded-lg border px-4 py-2">Hủy</button><button type="submit" disabled={contractSaving} className="rounded-lg bg-blue-600 px-5 py-2 font-medium text-white disabled:opacity-50">{contractSaving ? 'Đang lưu...' : contractEditingId ? 'Lưu thay đổi' : 'Tạo hợp đồng'}</button></div>
        </form>
      </div>}

      {(contractDetails || contractLoading) && <div className="fixed inset-0 z-[125] flex items-center justify-center bg-slate-950/55 p-3 sm:p-6" onMouseDown={(event) => { if (event.target === event.currentTarget && !contractLoading) setContractDetails(null); }}>
        <div className="flex max-h-[92vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl">
          {contractLoading ? <p className="py-16 text-center text-gray-500">Đang tải chi tiết...</p> : contractDetails && <>
            <div className="flex items-start justify-between gap-4 border-b border-gray-200 px-6 py-5 sm:px-8">
              <div className="min-w-0"><p className="text-xs font-semibold uppercase tracking-wide text-blue-600">Chi tiết hợp đồng</p><h2 className="mt-1 truncate text-xl font-semibold text-gray-900 sm:text-2xl">{contractDetails.contractCode}</h2><p className="mt-2 text-sm text-gray-600">Bên ký: <span className="font-medium text-gray-800">{contractDetails.signingPartyType === 'HOSPITAL' ? contractDetails.signingHospital?.label || contractDetails.signingPartyName : contractDetails.signingPartyName || 'Chưa xác định'}</span><span className="mx-2 text-gray-300">·</span><span className="rounded-full bg-blue-50 px-2.5 py-1 text-xs font-medium text-blue-700">{{ CARING: 'Đang chăm sóc', CONTRACTED: 'Đã ký', CANCELLED: 'Đã hủy' }[contractDetails.status || ''] || contractDetails.status || '—'}</span></p></div>
              <button type="button" onClick={() => setContractDetails(null)} className="shrink-0 rounded-lg border border-gray-300 px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50">Đóng</button>
            </div>
            <div className="flex-1 space-y-7 overflow-y-auto px-6 py-6 sm:px-8 sm:py-7">
              <div className="grid gap-3 sm:grid-cols-3">
                <div className="rounded-xl border border-gray-200 bg-gray-50/70 p-4"><div className="text-sm text-gray-500">Tổng số lượng</div><div className="mt-2 text-xl font-semibold text-gray-900">{Number(contractDetails.totalQuantity || 0).toLocaleString('vi-VN')} <span className="text-sm font-normal text-gray-500">kiosk</span></div></div>
                <div className="rounded-xl border border-gray-200 bg-gray-50/70 p-4"><div className="text-sm text-gray-500">Tổng tiền hợp đồng</div><div className="mt-2 text-xl font-semibold text-gray-900">{Number(contractDetails.totalPrice || 0).toLocaleString('vi-VN')} ₫</div></div>
                <div className="rounded-xl border border-gray-200 bg-gray-50/70 p-4"><div className="text-sm text-gray-500">Trạng thái thanh toán</div><div className="mt-2 text-base font-semibold text-gray-900">{{ CHUA_THANH_TOAN: 'Chưa thanh toán', DA_THANH_TOAN: 'Đã thanh toán một phần', THANH_TOAN_HET: 'Đã thanh toán hết' }[contractDetails.paymentStatus || ''] || contractDetails.paymentStatus || 'Chưa thanh toán'}</div></div>
              </div>
              {!!contractDetails.paymentInstallments?.length && <section className="rounded-xl border border-gray-200 p-5 sm:p-6"><div className="mb-4"><h3 className="font-semibold text-gray-900">Lịch sử thanh toán hợp đồng</h3><p className="mt-1 text-sm text-gray-500">Các lần thanh toán ghi nhận cho hợp đồng này.</p></div><ul className="space-y-2">{contractDetails.paymentInstallments.map((payment, index) => <li key={payment.id || index} className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-gray-50 px-4 py-3 text-sm"><span className="text-gray-600">Lần {payment.installmentNumber || index + 1}<span className="mx-2 text-gray-300">·</span>{formatPaymentDateTime(payment.paymentDate)}</span><b className="whitespace-nowrap text-gray-900">{Number(payment.amount || 0).toLocaleString('vi-VN')} ₫</b></li>)}</ul></section>}
              <section className="rounded-xl border border-gray-200 p-5 sm:p-6"><div className="mb-4"><h3 className="font-semibold text-gray-900">Các bệnh viện nhận phân bổ</h3><p className="mt-1 text-sm text-gray-500">{contractDetails.allocations?.length || 0} phân bổ trong hợp đồng.</p></div><div className="overflow-x-auto rounded-lg border border-gray-200"><table className="w-full min-w-[760px] divide-y divide-gray-200 text-sm"><thead className="bg-gray-50"><tr className="text-left text-xs font-semibold uppercase tracking-wide text-gray-500"><th className="w-[32%] px-4 py-3">Bệnh viện</th><th className="w-[18%] px-4 py-3">Phần cứng</th><th className="w-[12%] px-4 py-3 text-center">Số lượng</th><th className="w-[19%] px-4 py-3 text-right">Giá trị</th><th className="w-[19%] px-4 py-3">Người phụ trách</th></tr></thead><tbody className="divide-y divide-gray-100">{(contractDetails.allocations || []).map((allocation, index) => <tr key={allocation.businessProjectId || index} className="align-top hover:bg-gray-50/70"><td className="px-4 py-4 font-medium leading-6 text-gray-900">{allocation.hospital?.label || '—'}</td><td className="px-4 py-4 leading-6 text-gray-700">{allocation.hardware?.label || '—'}</td><td className="whitespace-nowrap px-4 py-4 text-center text-gray-700">{Number(allocation.quantity || 0).toLocaleString('vi-VN')}</td><td className="whitespace-nowrap px-4 py-4 text-right font-medium text-gray-900">{Number(allocation.totalPrice || 0).toLocaleString('vi-VN')} ₫</td><td className="px-4 py-4 leading-6 text-gray-700">{allocation.picUser?.label || '—'}</td></tr>)}</tbody></table></div></section>
            </div>
          </>}
        </div>
      </div>}

      <div className="flex items-center justify-between mb-6">
        <h1 className="text-3xl font-extrabold mb-0">Quản lý Kinh doanh</h1>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => { setContractView(false); setCurrentPage(0); }} className={`rounded-xl border px-4 py-2.5 text-sm font-medium ${!contractView ? 'bg-blue-600 text-white border-blue-600' : 'bg-white text-gray-700 border-gray-300'}`}>Theo bệnh viện</button>
          <button type="button" onClick={() => { setContractView(true); setContractPage(0); }} className={`rounded-xl border px-4 py-2.5 text-sm font-medium ${contractView ? 'bg-blue-600 text-white border-blue-600' : 'bg-white text-gray-700 border-gray-300'}`}>Theo hợp đồng</button>
        </div>
        {canManage && (
          <button
            type="button"
            onClick={openBusinessCreateModal}
            className="rounded-xl border px-6 py-3 text-sm font-medium text-white transition-all flex items-center gap-2 border-blue-500 bg-blue-500 hover:bg-blue-600 hover:shadow-md"
          >
            <PlusIcon style={{ width: 18, height: 18, fill: 'white' }} />
            <span>Thêm mới</span>
          </button>
        )}
      </div>
      <ComponentCard title="Tìm kiếm & Lọc">
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-3">
            <input
              type="text"
              placeholder="Tìm theo mã hợp đồng / bệnh viện"
              value={filterSearch}
              onChange={(e) => setFilterSearch(e.target.value)}
              className="rounded-full border border-gray-200 px-4 py-2.5 text-sm shadow-sm min-w-[240px] focus:outline-none focus:ring-2 focus:ring-blue-100 focus:border-blue-500 transition"
            />
            <div className="relative" ref={dateFilterRef}>
              <button
                type="button"
                onClick={() => {
                  setPendingFilterStart(filterStartFrom);
                  setPendingFilterEnd(filterStartTo);
                  setDateFilterOpen((prev) => !prev);
                }}
                className="rounded-full border border-gray-200 px-4 py-2.5 text-sm shadow-sm hover:bg-gray-50 transition flex items-center gap-2"
              >
                <span>📅</span>
                <span>Lọc theo thời gian</span>
              </button>
              {dateFilterOpen && (
                <div className="absolute z-40 mt-2 w-72 rounded-xl border border-gray-200 bg-white shadow-xl p-4 space-y-3">
                  <div>
                    <label className="block text-xs font-semibold text-gray-600 mb-1">Bắt đầu từ</label>
                    <input
                      type="date"
                      value={pendingFilterStart}
                      onChange={(e) => setPendingFilterStart(e.target.value)}
                      ref={pendingStartInputRef}
                      onFocus={(e) => {
                        if (typeof e.currentTarget.showPicker === 'function') {
                          e.currentTarget.showPicker();
                        }
                      }}
                      onClick={(e) => {
                        if (typeof e.currentTarget.showPicker === 'function') {
                          e.currentTarget.showPicker();
                        }
                      }}
                      className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-100 focus:border-blue-500 cursor-pointer"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-gray-600 mb-1">Đến</label>
                    <input
                      type="date"
                      value={pendingFilterEnd}
                      onChange={(e) => setPendingFilterEnd(e.target.value)}
                      ref={pendingEndInputRef}
                      onFocus={(e) => {
                        if (typeof e.currentTarget.showPicker === 'function') {
                          e.currentTarget.showPicker();
                        }
                      }}
                      onClick={(e) => {
                        if (typeof e.currentTarget.showPicker === 'function') {
                          e.currentTarget.showPicker();
                        }
                      }}
                      className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-100 focus:border-blue-500 cursor-pointer"
                    />
                  </div>
                  <div className="flex items-center justify-between pt-2">
                    <button
                      type="button"
                      onClick={() => {
                        setPendingFilterStart('');
                        setPendingFilterEnd('');
                      }}
                      className="text-sm text-gray-500 hover:text-gray-700"
                    >
                      Xóa chọn
                    </button>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setDateFilterOpen(false)}
                        className="px-3 py-1.5 text-sm rounded-full border border-gray-300 text-gray-600 hover:bg-gray-50"
                      >
                        Đóng
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setDateFilterOpen(false);
                          setFilterStartFrom(pendingFilterStart);
                          setFilterStartTo(pendingFilterEnd);
                        }}
                        className="px-3 py-1.5 text-sm rounded-full bg-blue-600 text-white hover:bg-blue-700"
                      >
                        Lọc
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>
            <div className="flex items-center gap-2">
              <span className="text-sm text-gray-600">Người phụ trách</span>
              <FilterPersonInChargeSelect
                value={filterPicId ? String(filterPicId) : ''}
                onChange={(v) => setFilterPicId(v ? Number(v) : null)}
                options={businessPicOptionsState.map(opt => ({
                  id: opt.id,
                  name: opt.label,
                  phone: (opt as any).phone || null,
                }))}
              />
            </div>
          </div>
          <div className="flex mt-4 flex-wrap items-center gap-3 mt-6">
            <div className="flex items-center gap-2">
              <span className="text-sm text-gray-600">Trạng thái HĐ</span>
              <select
                value={filterStatus}
                onChange={(e) => setFilterStatus(e.target.value)}
                className="rounded-full border border-gray-200 px-3 py-2 text-sm shadow-sm focus:outline-none focus:ring-2 focus:ring-blue-100 focus:border-blue-500 transition min-w-[150px]"
              >
                <option value="ALL">— Tất cả —</option>
                <option value="CARING">Đang chăm sóc</option>
                <option value="CONTRACTED">Ký hợp đồng</option>
                <option value="CANCELLED">Hủy</option>
              </select>
            </div>
            <div className="flex items-center gap-2">
              <span className="text-sm text-gray-600">Thanh toán</span>
              <select
                value={filterPaymentStatus}
                onChange={(e) => setFilterPaymentStatus(e.target.value)}
                className="rounded-full border border-gray-200 px-3 py-2 text-sm shadow-sm focus:outline-none focus:ring-2 focus:ring-blue-100 focus:border-blue-500 transition min-w-[150px]"
              >
                <option value="ALL">— Tất cả —</option>
                <option value="CHUA_THANH_TOAN">Chưa thanh toán</option>
                <option value="DA_THANH_TOAN">Đã thanh toán</option>
                <option value="THANH_TOAN_HET">Thanh toán hết</option>
              </select>
            </div>
            <div className="ml-auto flex items-center gap-2">
              <button
                type="button"
                onClick={clearFilters}
                className="inline-flex items-center gap-2 rounded-full border border-gray-300 px-4 py-2 text-sm font-medium text-gray-600 hover:bg-gray-50 transition"
              >
                <span>Xóa</span>
              </button>
              <button
                type="button"
                onClick={exportExcel}
                disabled={exporting}
                className="inline-flex items-center gap-2 rounded-full bg-green-600 px-4 py-2 text-sm font-medium text-white shadow hover:bg-green-700 transition disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {exporting ? (
                  <>
                    <svg className="animate-spin h-4 w-4" viewBox="0 0 24 24"><circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" fill="none" /><path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" /></svg>
                    <span>Đang xuất...</span>
                  </>
                ) : (
                  <>
                    <FiDownload className="h-4 w-4" />
                    <span>Xuất Excel</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
        <div className="mt-4 text-sm font-semibold text-gray-700">
          Tổng hợp đồng:
          <span className="ml-1 text-blue-800">{totalItems}</span>
        </div>
        {(filterStartFrom || filterStartTo) && (
          <div className="mt-2 text-xs text-gray-500">
            Đang lọc từ{' '}
            <span className="font-semibold text-blue-600">
              {formatFilterDateLabel(filterStartFrom)}
            </span>{' '}
            đến{' '}
            <span className="font-semibold text-blue-600">
              {formatFilterDateLabel(filterStartTo)}
            </span>
          </div>
        )}
      </ComponentCard>
      {contractView && (
        <div className="mt-10.5 mb-6 rounded-2xl border border-gray-200 bg-white">
          <div className="flex items-center justify-between border-b border-gray-200 px-6 py-5"><h3 className="text-base font-medium text-gray-800">Danh sách hợp đồng</h3><span className="text-sm text-gray-500">Mỗi dòng là một hợp đồng; bấm xem để mở các viện được phân bổ.</span></div>
          <StickyTableFooter
            footer={
              <div className="border-t border-gray-200 px-6 py-4">
                <Pagination
                  currentPage={contractPage}
                  totalPages={contractPages}
                  totalItems={contractTotalItems}
                  itemsPerPage={contractItemsPerPage}
                  onPageChange={setContractPage}
                  onItemsPerPageChange={(size) => { setContractItemsPerPage(size); setContractPage(0); }}
                  showItemsPerPage={true}
                />
              </div>
            }
          >
            <table className="w-full min-w-[1100px] divide-y divide-gray-200">
              <thead className="relative z-30 bg-gray-50"><tr className="text-left text-xs font-semibold uppercase tracking-wider text-gray-600">
                <th className="whitespace-nowrap px-4 py-3 text-center">STT</th><th className="whitespace-nowrap px-4 py-3">Mã hợp đồng</th><th className="px-4 py-3">Bên ký</th><th className="whitespace-nowrap px-4 py-3">Số viện</th>
                {([
                  ['totalPrice', 'Tổng tiền'],
                  ['totalDebt', 'Tổng công nợ'],
                  ['totalQuantity', 'Tổng số lượng'],
                ] as const).map(([field, label]) => <th key={field} aria-sort={contractSortField === field ? (contractSortDirection === 'asc' ? 'ascending' : 'descending') : 'none'} className="whitespace-nowrap px-4 py-3">
                  <button type="button" onClick={() => toggleContractSort(field)} className="inline-flex items-center gap-1.5 hover:text-blue-600" title={`Sắp xếp ${label}`}>
                    {label}<span className={contractSortField === field ? 'text-blue-600' : 'text-gray-400'}>{contractSortField === field ? (contractSortDirection === 'asc' ? '↑' : '↓') : '↕'}</span>
                  </button>
                </th>)}
                <th className="whitespace-nowrap px-4 py-3">Trạng thái</th><th className="sticky right-0 z-20 whitespace-nowrap border-l border-gray-200 bg-gray-50 px-4 py-3 text-center">Thao tác</th>
              </tr>
                {contractTotalItems > 0 && <tr className="border-b border-gray-200 bg-blue-50 font-semibold text-gray-900">
                  <td className="whitespace-nowrap px-4 py-3 text-center text-sm font-bold">Tổng</td><td className="px-4 py-3"></td><td className="px-4 py-3"></td><td className="px-4 py-3"></td>
                  <td className="whitespace-nowrap px-4 py-3">{Number(contractSummary.totalPrice || 0).toLocaleString('vi-VN')} ₫</td>
                  <td className={`whitespace-nowrap px-4 py-3 ${contractSummary.totalDebt > 0 ? 'text-red-600' : 'text-green-600'}`}>{Number(contractSummary.totalDebt || 0).toLocaleString('vi-VN')} ₫</td>
                  <td className="whitespace-nowrap px-4 py-3 text-center">{Number(contractSummary.totalQuantity || 0).toLocaleString('vi-VN')}</td><td className="px-4 py-3"></td><td className="sticky right-0 z-10 whitespace-nowrap border-l border-blue-100/60 bg-blue-50 px-4 py-3"></td>
                </tr>}
              </thead>
              <tbody className="divide-y divide-gray-200">
                {contractRows.length === 0 ? <tr><td colSpan={9} className="px-4 py-10 text-center text-gray-500">Chưa có hợp đồng</td></tr> : sortedContractRows.map((contract, index) => <tr key={contract.id} className="group transition hover:bg-gray-50">
                  <td className="whitespace-nowrap px-4 py-3 text-center text-gray-500">{contractPage * contractItemsPerPage + index + 1}</td>
                  <td className="px-4 py-3 font-semibold">{contract.contractCode || `HD${contract.id}`}</td>
                  <td className="px-4 py-3">{contract.signingPartyType === 'HOSPITAL' ? contract.signingHospital?.label || contract.signingPartyName || 'Bệnh viện' : contract.signingPartyType === 'SPONSOR' ? contract.signingPartyName || 'Đơn vị tài trợ' : 'Chưa xác định'}</td>
                  <td className="px-4 py-3">{contract.allocationCount ?? contract.allocations?.length ?? '—'}</td>
                  <td className="whitespace-nowrap px-4 py-3 font-semibold">{Number(contract.totalPrice || 0).toLocaleString('vi-VN')} ₫</td>
                  <td className={`whitespace-nowrap px-4 py-3 font-semibold ${getContractDebt(contract) > 0 ? 'text-red-600' : 'text-green-600'}`}>{getContractDebt(contract).toLocaleString('vi-VN')} ₫</td>
                  <td className="px-4 py-3">{Number(contract.totalQuantity || 0).toLocaleString('vi-VN')}</td>
                  <td className="px-4 py-3">{canManage ? <select value={contract.status || 'CARING'} onChange={(event) => void changeContractStatus(contract.id, event.target.value)} className="rounded border px-2 py-1"><option value="CARING">Đang chăm sóc</option><option value="CONTRACTED">Đã ký</option><option value="CANCELLED">Đã hủy</option></select> : contract.status || '—'}</td>
                  <td className="sticky right-0 z-10 whitespace-nowrap border-l border-gray-200 bg-white px-4 py-3 shadow-[-4px_0_8px_-2px_rgba(0,0,0,0.06)] transition-colors group-hover:bg-gray-50">
                    <div className="flex items-center justify-center gap-1">
                      <button type="button" aria-label={`Xem hợp đồng ${contract.contractCode || contract.id}`} title="Xem hợp đồng và các phân bổ" onClick={() => void showContractDetails(contract.id)} className="rounded-lg p-1.5 text-gray-500 transition hover:bg-blue-100 hover:text-blue-600"><EyeIcon style={{ width: 18, height: 18 }} /></button>
                      {canManage && <button type="button" aria-label="Sửa hợp đồng" title="Sửa" disabled={contractLoading} onClick={() => void openContractEditModal(contract.id)} className="rounded-lg p-1.5 text-gray-500 transition hover:bg-yellow-100 hover:text-orange-600 disabled:cursor-not-allowed disabled:opacity-50">{contractLoading ? <span className="block h-[18px] w-[18px] animate-spin rounded-full border-2 border-gray-300 border-t-orange-500" /> : <PencilIcon style={{ width: 18, height: 18 }} />}</button>}
                      {canManage && (isSuperAdmin || contract.status !== 'CONTRACTED') && (
                        <button
                          type="button"
                          aria-label={`Xóa hợp đồng ${contract.contractCode || contract.id}`}
                          title="Xóa hợp đồng và các phân bổ"
                          disabled={deletingId !== null}
                          onClick={() => setPendingDelete({ id: contract.id, contract })}
                          className="rounded-lg p-1.5 text-gray-500 transition hover:bg-red-100 hover:text-red-600 disabled:opacity-50"
                        >
                          <TrashBinIcon style={{ width: 18, height: 18 }} />
                        </button>
                      )}
                    </div>
                  </td>
                </tr>)}
              </tbody>
            </table>
          </StickyTableFooter>
        </div>
      )}
      {!pageAllowed ? (
        <div className="text-red-600">Bạn không có quyền truy cập trang này.</div>
      ) : (
        <div className="mt-10.5">
          {/* Inline form kept for legacy but hidden on modal-enabled UI - keep for fallback */}
          <form onSubmit={handleSubmit} className="hidden space-y-3 mb-6 bg-white/60 p-4 rounded shadow-sm">
            <div>
              <label className="block text-sm font-medium mb-1">Mã hợp đồng</label>
              <input value={name} onChange={(e) => setName(e.target.value)} className="w-full rounded border px-3 py-2" />
            </div>
            <div>
              <label className="block text-sm font-medium mb-1">Phần cứng</label>
              <select value={selectedHardwareId ?? ''} onChange={(e) => {
                const v = e.target.value; setSelectedHardwareId(v ? Number(v) : null);
                const found = hardwareOptions.find(h => String(h.id) === v);
                if (found) {
                  // fetch hardware detail to read price (base-aware)
                  getHardwareById(found.id).then(r => {
                    const price = r && r.price != null ? Number(r.price) : null;
                    setSelectedHardwarePrice(price);
                    if (price != null) {
                      setUnitPrice(price);
                    }
                  }).catch(() => {
                    setSelectedHardwarePrice(null);
                    setUnitPrice('');
                  });
                } else {
                  setSelectedHardwarePrice(null);
                  setUnitPrice('');
                }
              }} className="w-full rounded border px-3 py-2">
                <option value="">— Chọn phần cứng —</option>
                {hardwareOptions.map(h => <option key={h.id} value={h.id}>{h.label} {h.subLabel ? `— ${h.subLabel}` : ''}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium mb-1">Số lượng Kiosk</label>
              <input
                type="number"
                min={0}
                value={quantity === '' ? '' : quantity}
                onChange={(e) => {
                  const val = e.target.value ? Number(e.target.value) : '';
                  handleQuantityChange(val);
                }}
                className="w-40 rounded border px-3 py-2"
              />
            </div>
            <div>
              <label className="block text-sm font-medium mb-1">Đơn giá 1 sản phẩm</label>
              <input
                type="number"
                step="0.01"
                min="0"
                value={unitPrice === '' ? '' : unitPrice}
                onChange={(e) => {
                  const val = e.target.value ? Number(e.target.value) : '';
                  handleUnitPriceChange(val);
                }}
                placeholder={selectedHardwarePrice != null ? `Giá mặc định: ${selectedHardwarePrice.toLocaleString()} ₫` : 'Nhập đơn giá'}
                className="w-full rounded border px-3 py-2"
              />
            </div>
            <div>
              <label className="block text-sm font-semibold mb-1 text-blue-600">Tổng tiền hợp đồng</label>
              <input
                type="number"
                step="0.01"
                min="0"
                value={totalContractValue === '' ? '' : totalContractValue}
                onChange={(e) => {
                  const val = e.target.value ? Number(e.target.value) : '';
                  handleTotalContractValueChange(val);
                }}
                placeholder="Nhập tổng tiền hợp đồng"
                className="w-full rounded border border-blue-400 px-3 py-2"
              />
            </div>
            <div>
              <label className="block text-sm font-medium mb-1">Đơn giá (NET)</label>
              <input
                type="number"
                step="0.01"
                min="0"
                value={unitPriceNet === '' ? '' : unitPriceNet}
                onChange={(e) => {
                  const val = e.target.value;
                  setUnitPriceNet(val === '' ? '' : Number(val));
                }}
                placeholder="Nhập đơn giá (NET)"
                className="w-full rounded border px-3 py-2"
              />
            </div>
            <div>
              <label className="block text-sm font-medium mb-1">Tổng tiền</label>
              <div className="p-2 font-semibold">{computeTotal().toLocaleString()}</div>
            </div>
            <div className="flex items-center gap-3">
              <div className="ml-auto text-sm text-gray-600 flex items-center gap-2">
                <DollarLineIcon style={{ width: 16, height: 16 }} />
                <span className="font-medium">{computeTotal() > 0 ? computeTotal().toLocaleString() + ' ₫' : '—'}</span>
              </div>
            </div>
          </form>

          {/* Create/Edit modal */}
          {showModal && (
            <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 backdrop-blur-sm" onMouseDown={(e) => { if (e.target === e.currentTarget && !saving) { setShowModal(false); setFieldErrors({}); setLastEdited(null); } }}>
              <div className="absolute inset-0 bg-black/50" />
              <div className="relative bg-white rounded-xl shadow-lg w-full max-w-4xl max-h-[95vh] flex flex-col">
                {/* Header - Fixed */}
                <div className="flex-shrink-0 px-4 sm:px-6 pt-4 sm:pt-6 pb-3 border-b border-gray-200">
                  <h3 className="text-lg sm:text-xl font-semibold">{editingId ? 'Cập nhật Kinh doanh' : 'Thêm Kinh doanh'}</h3>
                </div>
                {/* Form Content - Scrollable */}
                <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-4 sm:py-6">
                  <form id="business-form" onSubmit={handleSubmit} className="space-y-3">
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div>
                        <label className="block text-sm font-medium mb-1">Mã hợp đồng</label>
                        <input
                          value={name}
                          onChange={(e) => {
                            setName(e.target.value);
                            clearFieldError('name');
                          }}
                          className={`w-full rounded border px-3 py-2 ${fieldErrors.name ? 'border-red-500' : ''}`}
                        />
                        {fieldErrors.name && <div className="mt-1 text-sm text-red-600">{fieldErrors.name}</div>}
                      </div>
                      {!editingId && <div>
                        <label className="block text-sm font-medium mb-1">Bên ký hợp đồng</label>
                        <select value={signingPartyType} onChange={(event) => { const type = event.target.value as 'HOSPITAL' | 'SPONSOR'; setSigningPartyType(type); if (type === 'HOSPITAL') { setAdditionalAllocations([]); setAdditionalHospitalOptions({}); } }} className="w-full rounded border px-3 py-2">
                          <option value="HOSPITAL">Bệnh viện ký trực tiếp</option>
                          <option value="SPONSOR">Đơn vị tài trợ ký</option>
                        </select>
                        <p className="mt-1 text-xs text-gray-500">Hợp đồng mới bắt đầu ở trạng thái Đang chăm sóc.</p>
                      </div>}
                      {(Boolean(editingId) || signingPartyType === 'HOSPITAL') && <div>
                        <label className="block text-sm font-medium mb-1">Phần cứng</label>
                        <select
                          value={selectedHardwareId ?? ''}
                          onChange={(e) => {
                            const v = e.target.value;
                            setSelectedHardwareId(v ? Number(v) : null);
                            clearFieldError('selectedHardwareId');
                            const found = hardwareOptions.find(h => String(h.id) === v);
                            if (found) {
                              getHardwareById(found.id).then(r => {
                                const price = r && r.price != null ? Number(r.price) : null;
                                setSelectedHardwarePrice(price);
                                // Tự động điền giá vào input đơn giá khi chọn phần cứng
                                if (price != null) {
                                  setUnitPrice(price);
                                  setLastEdited('price');
                                }
                              }).catch(() => {
                                setSelectedHardwarePrice(null);
                                setUnitPrice('');
                              });
                            } else {
                              setSelectedHardwarePrice(null);
                              setUnitPrice('');
                            }
                          }}
                          className={`w-full rounded border px-3 py-2 ${fieldErrors.selectedHardwareId ? 'border-red-500' : ''}`}
                        >
                          <option value="">— Chọn phần cứng —</option>
                          {hardwareOptions.map(h => <option key={h.id} value={h.id}>{h.label} {h.subLabel ? `— ${h.subLabel}` : ''}</option>)}
                        </select>
                        {fieldErrors.selectedHardwareId && <div className="mt-1 text-sm text-red-600">{fieldErrors.selectedHardwareId}</div>}
                      </div>}
                      <div>
                        <label className="block text-sm font-medium mb-1">Người phụ trách</label>
                        <div className="relative" ref={picDropdownRef}>
                          <input
                            type="text"
                            value={picDropdownOpen ? picSearchInput : (selectedPicOption?.label ?? '')}
                            placeholder="Tìm người phụ trách..."
                            onFocus={() => {
                              setPicDropdownOpen(true);
                              setPicSearchInput('');
                            }}
                            onChange={(e) => {
                              setPicDropdownOpen(true);
                              setPicSearchInput(e.target.value);
                              clearFieldError('selectedPicId');
                            }}
                            className={`w-full rounded border px-3 py-2 ${fieldErrors.selectedPicId ? 'border-red-500' : ''}`}
                          />
                          {selectedPicOption && !picDropdownOpen && (
                            <button
                              type="button"
                              className="absolute right-2 top-1/2 -translate-y-1/2 text-gray-400"
                              onClick={() => {
                                setSelectedPicId(null);
                                setPicSearchInput('');
                                clearFieldError('selectedPicId');
                              }}
                              aria-label="Clear PIC"
                            >
                              ✕
                            </button>
                          )}
                          {picDropdownOpen && (
                            <div className="absolute z-50 mt-1 w-full rounded-lg border border-gray-200 bg-white shadow-lg max-h-52 overflow-auto">
                              {filteredBusinessPicOptions.length === 0 ? (
                                <div className="px-4 py-3 text-sm text-gray-500">Không tìm thấy người phù hợp</div>
                              ) : (
                                filteredBusinessPicOptions.map((opt) => {
                                  const isSelected = opt.id === selectedPicId;
                                  return (
                                    <div
                                      key={opt.id}
                                      className={`px-4 py-2 text-sm cursor-pointer hover:bg-blue-50 ${isSelected ? 'bg-blue-100' : ''}`}
                                      onMouseDown={(e) => {
                                        e.preventDefault();
                                        setSelectedPicId(opt.id);
                                        setPicDropdownOpen(false);
                                        setPicSearchInput('');
                                        clearFieldError('selectedPicId');
                                      }}
                                    >
                                      <div className="font-medium text-gray-800">{opt.label}</div>
                                      {(opt as any).phone && (
                                        <div className="text-xs text-gray-500">
                                          {(opt as any).phone}
                                        </div>
                                      )}
                                    </div>
                                  );
                                })
                              )}
                            </div>
                          )}
                        </div>
                        {fieldErrors.selectedPicId && <div className="mt-1 text-sm text-red-600">{fieldErrors.selectedPicId}</div>}
                      </div>
                      {(Boolean(editingId) || signingPartyType === 'HOSPITAL') && <div className="relative">
                        <label className="block text-sm font-medium mb-1">Bệnh viện</label>
                        <div className="relative hospital-dropdown-container">
                          <input
                            type="text"
                            value={hospitalSearchInput}
                            onChange={(e) => {
                              setHospitalSearchInput(e.target.value);
                              setHospitalDropdownOpen(true);
                              clearFieldError('selectedHospitalId');
                            }}
                            onFocus={() => {
                              setHospitalDropdownOpen(true);
                              // Không load tất cả khi focus - chỉ load khi user nhập ít nhất 2 ký tự
                              // if (!hospitalSearchInput) {
                              //   fetchHospitalOptions('');
                              // }
                            }}
                            placeholder="Tìm kiếm bệnh viện..."
                            className={`w-full rounded border px-3 py-2 ${fieldErrors.selectedHospitalId ? 'border-red-500' : ''}`}
                          />
                          {hospitalDropdownOpen && (
                            <div className="absolute z-50 w-full mt-1 bg-white border border-gray-300 rounded-lg shadow-lg">
                              {hospitalOptions.length === 0 ? (
                                <div className="px-4 py-2 text-sm text-gray-500">
                                  {hospitalSearchInput.trim().length < 2 ? "Nhập ít nhất 2 ký tự để tìm kiếm" : "Không tìm thấy bệnh viện"}
                                </div>
                              ) : (
                                <div className="max-h-[200px] overflow-y-auto">
                                  {hospitalOptions.map((hospital) => (
                                    <div
                                      key={hospital.id}
                                      onClick={() => {
                                        setSelectedHospitalId(hospital.id);
                                        setHospitalSearchInput(hospital.label);
                                        setHospitalDropdownOpen(false);
                                        clearFieldError('selectedHospitalId');
                                        api.get(`/api/v1/auth/hospitals/${hospital.id}`).then(r => {
                                          const d = r.data || {};
                                          const phone = d.contactNumber || d.contact_number || d.contactPhone || d.contact_phone || null;
                                          setSelectedHospitalPhone(phone);
                                        }).catch(() => setSelectedHospitalPhone(null));
                                      }}
                                      className={`px-4 py-2 cursor-pointer hover:bg-blue-50 ${selectedHospitalId === hospital.id ? 'bg-blue-100' : ''
                                        }`}
                                    >
                                      <div className="text-sm text-gray-900">{hospital.label}</div>
                                    </div>
                                  ))}
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                        {fieldErrors.selectedHospitalId && <div className="mt-1 text-sm text-red-600">{fieldErrors.selectedHospitalId}</div>}
                        {selectedHospitalPhone && !fieldErrors.selectedHospitalId && <div className="mt-1 text-sm text-gray-700">Số điện thoại bệnh viện: <span className="font-medium">{selectedHospitalPhone}</span></div>}
                      </div>}
                      <div>
                        <label className="block text-sm font-medium mb-1">Trạng thái</label>
                        <select value={statusValue} onChange={handleStatusChange} className="w-full rounded border px-3 py-2">
                          <option value="CARING">Đang chăm sóc</option>
                          <option value="CONTRACTED">Ký hợp đồng</option>
                          <option value="CANCELLED">Hủy</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-sm font-medium mb-1">{!editingId && signingPartyType === 'SPONSOR' ? 'Tổng số lượng Kiosk của hợp đồng' : 'Số lượng Kiosk'}</label>
                        {!editingId && signingPartyType === 'SPONSOR' ? <div className="rounded border bg-blue-50 px-3 py-2 font-semibold text-blue-800">{newContractTotalQuantity}</div> : <input
                          type="number"
                          min={0}
                          value={quantity === '' ? '' : quantity}
                          onChange={(e) => {
                            const val = e.target.value ? Number(e.target.value) : '';
                            handleQuantityChange(val);
                          }}
                          className={`w-full rounded border px-3 py-2 ${fieldErrors.quantity ? 'border-red-500' : ''}`}
                        />}
                        {fieldErrors.quantity && <div className="mt-1 text-sm text-red-600">{fieldErrors.quantity}</div>}
                      </div>
                      <div>
                        <label className="block text-sm font-medium mb-1">Chăm sóc khách hàng</label>
                        {canManage ? (
                          <input
                            type="text"
                            value={commissionDisplay || formatNumber(commission)}
                            onChange={(e) => {
                              const inputValue = e.target.value;
                              // Parse giá trị số từ input (loại bỏ dấu chấm và ký tự không phải số)
                              const parsed = parseFormattedNumber(inputValue);
                              // Lưu giá trị số
                              setCommission(parsed);
                              // Format lại ngay lập tức với dấu chấm phân cách hàng nghìn
                              if (parsed !== '') {
                                const formatted = formatNumber(parsed);
                                setCommissionDisplay(formatted);
                              } else {
                                setCommissionDisplay('');
                              }
                              clearFieldError('commission');
                            }}
                            onBlur={() => {
                              // Đảm bảo format đúng khi blur
                              if (commission !== '') {
                                setCommissionDisplay(formatNumber(commission));
                              } else {
                                setCommissionDisplay('');
                              }
                            }}
                            onFocus={() => {
                              // Khi focus, hiển thị giá trị đã format
                              if (commission !== '') {
                                setCommissionDisplay(formatNumber(commission));
                              } else {
                                setCommissionDisplay('');
                              }
                            }}
                            className="w-full rounded border px-3 py-2"
                            placeholder="Nhập số tiền hoa hồng "
                          />
                        ) : (
                          <div className="p-2 text-gray-700">{commission !== '' ? formatNumber(commission) + ' ₫' : '—'}</div>
                        )}
                      </div>
                      {(signingPartyType === 'SPONSOR' || Boolean(editingId)) && <div>
                        <label className="block text-sm font-medium mb-1">Đơn vị tài trợ</label>
                        <input
                          type="text"
                          value={bankName}
                          onChange={(e) => setBankName(e.target.value)}
                          required={!editingId && signingPartyType === 'SPONSOR'}
                          className="w-full rounded border px-3 py-2"
                          placeholder="Nhập đơn vị tài trợ"
                        />
                        {fieldErrors.bankName && <div className="mt-1 text-sm text-red-600">{fieldErrors.bankName}</div>}
                      </div>}
                      {(signingPartyType === 'SPONSOR' || Boolean(editingId)) && <div>
                        <label className="block text-sm font-medium mb-1">Liên hệ đơn vị tài trợ</label>
                        <input
                          type="text"
                          value={bankContactPerson}
                          onChange={(e) => setBankContactPerson(e.target.value)}
                          className="w-full rounded border px-3 py-2"
                          placeholder="Nhập người liên hệ"
                        />
                      </div>}
                      <div>
                        <label className="block text-sm font-semibold mb-1 text-blue-600">Tổng tiền hợp đồng</label>
                        <div className="flex items-center gap-2">
                          <input
                            type="text"
                            value={formatNumber(totalContractValue)}
                            onChange={(e) => {
                              const parsed = parseFormattedNumber(e.target.value);
                              handleTotalContractValueChange(parsed);
                            }}
                            onBlur={(e) => {
                              const parsed = parseFormattedNumber(e.target.value);
                              handleTotalContractValueChange(parsed);
                            }}
                            placeholder="Nhập tổng tiền hợp đồng"
                            className={`w-full flex-1 rounded border px-3 py-2 ${fieldErrors.totalContractValue ? 'border-red-500' : 'border-blue-400'}`}
                          />
                        </div>
                        {fieldErrors.totalContractValue && <div className="mt-1 text-sm text-red-600">{fieldErrors.totalContractValue}</div>}
                      </div>
                      {!editingId && signingPartyType === 'SPONSOR' && <div className="md:col-span-2 rounded-xl border border-blue-100 bg-blue-50/50 p-4">
                        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                          <div><div className="font-semibold text-gray-800">Phân bổ cho bệnh viện</div><p className="mt-1 text-xs text-gray-500">Nhập bệnh viện, phần cứng và số lượng tại từng dòng. Giá trị mỗi viện được chia theo số kiosk từ tổng tiền hợp đồng.</p></div>
                          <button type="button" onClick={() => setAdditionalAllocations((rows) => [...rows, emptyContractAllocation()])} className="rounded-lg border border-blue-300 bg-white px-3 py-2 text-sm font-medium text-blue-700">+ Thêm bệnh viện</button>
                        </div>
                        <div className="mb-3 rounded-lg border bg-white p-3">
                          <div className="mb-2 text-sm font-semibold">Phân bổ #1</div>
                          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                          <div className="relative hospital-dropdown-container text-xs font-medium text-gray-600">Bệnh viện
                            <input type="text" autoComplete="off" value={hospitalSearchInput} onChange={(event) => { setHospitalSearchInput(event.target.value); setHospitalDropdownOpen(true); clearFieldError('selectedHospitalId'); }} onFocus={() => setHospitalDropdownOpen(true)} placeholder="Tìm kiếm bệnh viện..." className={`mt-1 w-full rounded border px-2.5 py-2 text-sm font-normal text-gray-900 ${fieldErrors.selectedHospitalId ? 'border-red-500' : ''}`} />
                            {hospitalDropdownOpen && <div className="absolute left-0 right-0 top-full z-30 mt-1 max-h-52 overflow-y-auto rounded-md border bg-white py-1 shadow-lg">
                              {hospitalOptions.length === 0 ? <div className="px-3 py-2 text-xs text-gray-500">{hospitalSearchInput.trim().length < 2 ? 'Nhập ít nhất 2 ký tự để tìm bệnh viện' : 'Không tìm thấy bệnh viện'}</div> : hospitalOptions.map((hospital) => <button key={hospital.id} type="button" onClick={() => { setSelectedHospitalId(hospital.id); setHospitalSearchInput(hospital.label); setHospitalDropdownOpen(false); clearFieldError('selectedHospitalId'); api.get(`/api/v1/auth/hospitals/${hospital.id}`).then((response) => { const data = response.data || {}; setSelectedHospitalPhone(data.contactNumber || data.contact_number || data.contactPhone || data.contact_phone || null); }).catch(() => setSelectedHospitalPhone(null)); }} className={`block w-full px-3 py-2 text-left text-sm text-gray-800 hover:bg-blue-50 ${selectedHospitalId === hospital.id ? 'bg-blue-100' : ''}`}>{hospital.label}</button>)}
                            </div>}
                          </div>
                          <label className="text-xs font-medium text-gray-600">Phần cứng<select value={selectedHardwareId ?? ''} onChange={(event) => { const value = event.target.value; setSelectedHardwareId(value ? Number(value) : null); clearFieldError('selectedHardwareId'); const hardware = hardwareOptions.find((item) => String(item.id) === value); if (hardware) { getHardwareById(hardware.id).then((response) => { const price = response?.price != null ? Number(response.price) : null; setSelectedHardwarePrice(price); if (price != null) { setUnitPrice(price); setLastEdited('price'); } }).catch(() => { setSelectedHardwarePrice(null); setUnitPrice(''); }); } else { setSelectedHardwarePrice(null); setUnitPrice(''); } }} className={`mt-1 w-full rounded border px-2.5 py-2 text-sm ${fieldErrors.selectedHardwareId ? 'border-red-500' : ''}`}><option value="">— Chọn phần cứng —</option>{hardwareOptions.map((hardware) => <option key={hardware.id} value={hardware.id}>{hardware.label}{hardware.subLabel ? ` — ${hardware.subLabel}` : ''}</option>)}</select></label>
                          <label className="text-xs font-medium text-gray-600">Số lượng cây<input type="number" min="1" value={quantity} onChange={(event) => handleQuantityChange(event.target.value ? Number(event.target.value) : '')} className={`mt-1 w-full rounded border px-2.5 py-2 text-sm ${fieldErrors.quantity ? 'border-red-500' : ''}`} /></label>
                          <div className="text-xs font-medium text-gray-600">Đơn giá bình quân/kiosk<div className="mt-1 rounded border bg-gray-50 px-2.5 py-2 text-sm text-gray-800">{sponsorAverageUnitPrice.toLocaleString('vi-VN', { maximumFractionDigits: 2 })} ₫</div></div>
                          <label className="text-xs font-medium text-gray-600">Đơn giá NET<input type="number" min="0" value={unitPriceNet} onChange={(event) => setUnitPriceNet(event.target.value ? Number(event.target.value) : '')} className="mt-1 w-full rounded border px-2.5 py-2 text-sm" /></label>
                          </div>
                          {fieldErrors.selectedHospitalId && <div className="mt-1 text-sm text-red-600">{fieldErrors.selectedHospitalId}</div>}
                          {(fieldErrors.selectedHardwareId || fieldErrors.quantity || fieldErrors.selectedPicId) && <div className="mt-1 text-sm text-red-600">{fieldErrors.selectedHardwareId || fieldErrors.quantity || fieldErrors.selectedPicId}</div>}
                          {selectedHospitalPhone && <div className="mt-1 text-xs text-gray-600">Số điện thoại bệnh viện: {selectedHospitalPhone}</div>}
                          <div className="mt-2 flex flex-wrap items-center gap-3 text-xs"><label className="inline-flex items-center gap-2"><input type="checkbox" checked={warrantyEnabled} onChange={(event) => setWarrantyEnabled(event.target.checked)} />Có bảo hành</label>{warrantyEnabled && <><input aria-label="Ngày bắt đầu bảo hành" type="datetime-local" value={warrantyStartDateValue} onChange={(event) => setWarrantyStartDateValue(event.target.value)} className="rounded border px-2 py-1" /><input aria-label="Ngày kết thúc bảo hành" type="datetime-local" value={warrantyEndDateValue} onChange={(event) => setWarrantyEndDateValue(event.target.value)} className="rounded border px-2 py-1" /></>}</div>
                          {(fieldErrors.warrantyStartDateValue || fieldErrors.warrantyEndDateValue) && <div className="mt-1 text-sm text-red-600">{fieldErrors.warrantyStartDateValue || fieldErrors.warrantyEndDateValue}</div>}
                          <div className="mt-2 text-right text-xs text-gray-500">Thành tiền: {(sponsorAllocationValues[0] || 0).toLocaleString('vi-VN')} ₫</div>
                        </div>
                        {additionalAllocations.length === 0 ? <p className="text-sm text-gray-500">Chưa thêm bệnh viện phân bổ bổ sung.</p> : <div className="space-y-3">
                          {additionalAllocations.map((allocation, index) => <div key={allocation.draftId} className="rounded-lg border bg-white p-3">
                            <div className="mb-2 flex items-center justify-between"><span className="text-sm font-semibold">Phân bổ #{index + 2}</span><button type="button" onClick={() => { setAdditionalAllocations((rows) => rows.filter((row) => row.draftId !== allocation.draftId)); setAdditionalHospitalOptions((options) => { const next = { ...options }; delete next[allocation.draftId]; return next; }); }} className="text-sm text-red-600">Xóa</button></div>
                            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                              <div className="relative text-xs font-medium text-gray-600">Bệnh viện<input type="text" autoComplete="off" value={allocation.hospitalSearch} onChange={(event) => { void searchAdditionalAllocationHospitals(allocation.draftId, event.target.value); }} placeholder="Tìm kiếm bệnh viện..." className="mt-1 w-full rounded border px-2.5 py-2 text-sm font-normal text-gray-900" />
                                {allocation.hospitalSearch.trim().length > 0 && !allocation.hospitalId && <div className="absolute left-0 right-0 top-full z-30 mt-1 max-h-52 overflow-y-auto rounded-md border bg-white py-1 shadow-lg">
                                  {allocation.hospitalSearch.trim().length < 2 ? <div className="px-3 py-2 text-xs text-gray-500">Nhập ít nhất 2 ký tự để tìm bệnh viện</div> : (additionalHospitalOptions[allocation.draftId] || []).length > 0 ? (additionalHospitalOptions[allocation.draftId] || []).map((hospital) => <button key={hospital.id} type="button" onClick={() => selectAdditionalAllocationHospital(allocation.draftId, hospital)} className="block w-full px-3 py-2 text-left text-sm text-gray-800 hover:bg-blue-50">{hospital.label}</button>) : <div className="px-3 py-2 text-xs text-gray-500">Không tìm thấy bệnh viện</div>}
                                </div>}
                              </div>
                              <label className="text-xs font-medium text-gray-600">Phần cứng<select value={allocation.hardwareId} onChange={(event) => setAdditionalAllocations((rows) => rows.map((row, rowIndex) => rowIndex === index ? { ...row, hardwareId: event.target.value ? Number(event.target.value) : '' } : row))} className="mt-1 w-full rounded border px-2.5 py-2 text-sm"><option value="">— Chọn phần cứng —</option>{hardwareOptions.map((hardware) => <option key={hardware.id} value={hardware.id}>{hardware.label}</option>)}</select></label>
                              <label className="text-xs font-medium text-gray-600">Số lượng cây<input type="number" min="1" value={allocation.quantity} onChange={(event) => setAdditionalAllocations((rows) => rows.map((row, rowIndex) => rowIndex === index ? { ...row, quantity: event.target.value ? Number(event.target.value) : '' } : row))} className="mt-1 w-full rounded border px-2.5 py-2 text-sm" /></label>
                              <div className="text-xs font-medium text-gray-600">Đơn giá bình quân/kiosk<div className="mt-1 rounded border bg-gray-50 px-2.5 py-2 text-sm text-gray-800">{sponsorAverageUnitPrice.toLocaleString('vi-VN', { maximumFractionDigits: 2 })} ₫</div></div>
                              <label className="text-xs font-medium text-gray-600">Đơn giá NET<input type="number" min="0" value={allocation.unitPriceNet} onChange={(event) => setAdditionalAllocations((rows) => rows.map((row, rowIndex) => rowIndex === index ? { ...row, unitPriceNet: event.target.value ? Number(event.target.value) : '' } : row))} className="mt-1 w-full rounded border px-2.5 py-2 text-sm" /></label>
                            </div>
                            <div className="mt-2 flex flex-wrap items-center gap-3 text-xs"><label className="inline-flex items-center gap-2"><input type="checkbox" checked={allocation.hasWarranty} onChange={(event) => setAdditionalAllocations((rows) => rows.map((row, rowIndex) => rowIndex === index ? { ...row, hasWarranty: event.target.checked } : row))} />Có bảo hành</label>{allocation.hasWarranty && <><input aria-label="Ngày bắt đầu bảo hành" type="datetime-local" value={allocation.warrantyStartDate} onChange={(event) => setAdditionalAllocations((rows) => rows.map((row, rowIndex) => rowIndex === index ? { ...row, warrantyStartDate: event.target.value } : row))} className="rounded border px-2 py-1" /><input aria-label="Ngày kết thúc bảo hành" type="datetime-local" value={allocation.warrantyEndDate} onChange={(event) => setAdditionalAllocations((rows) => rows.map((row, rowIndex) => rowIndex === index ? { ...row, warrantyEndDate: event.target.value } : row))} className="rounded border px-2 py-1" /></>}</div>
                            <div className="mt-2 text-right text-xs text-gray-500">Thành tiền: {(sponsorAllocationValues[index + 1] || 0).toLocaleString('vi-VN')} ₫</div>
                          </div>)}
                          {fieldErrors.additionalAllocations && <div className="text-sm text-red-600">{fieldErrors.additionalAllocations}</div>}
                        </div>}
                        <div className="mt-3 flex flex-wrap justify-end gap-5 border-t pt-3 text-sm"><span>Tổng số lượng: <b>{newContractTotalQuantity}</b></span><span>Tổng giá trị: <b>{newContractTotalValue.toLocaleString('vi-VN')} ₫</b></span></div>
                      </div>}

                      {(Boolean(editingId) || signingPartyType === 'HOSPITAL') && <div>
                        <label className="block text-sm font-medium mb-1">Đơn giá 1 sản phẩm</label>
                        <div className="flex items-center gap-2">
                          <input
                            type="text"
                            value={formatNumber(unitPrice)}
                            onChange={(e) => {
                              const parsed = parseFormattedNumber(e.target.value);
                              handleUnitPriceChange(parsed);
                            }}
                            onBlur={(e) => {
                              const parsed = parseFormattedNumber(e.target.value);
                              handleUnitPriceChange(parsed);
                            }}
                            placeholder={selectedHardwarePrice != null ? `Giá mặc định: ${formatNumber(selectedHardwarePrice)} ₫` : 'Nhập đơn giá 1 sản phẩm'}
                            className=" w-full flex-1 rounded border px-3 py-2"
                          />
                        </div>
                        {fieldErrors.unitPrice && <div className="mt-1 text-sm text-red-600">{fieldErrors.unitPrice}</div>}
                      </div>}
                      {(Boolean(editingId) || signingPartyType === 'HOSPITAL') && <div>
                        <label className="block text-sm font-medium mb-1">Đơn giá (NET)</label>
                        <div className="flex items-center gap-2">
                          <input
                            type="text"
                            value={formatNumber(unitPriceNet)}
                            onChange={(e) => {
                              const parsed = parseFormattedNumber(e.target.value);
                              setUnitPriceNet(parsed);
                              clearFieldError('unitPriceNet');
                            }}
                            onBlur={(e) => {
                              // Format lại khi blur
                              const parsed = parseFormattedNumber(e.target.value);
                              setUnitPriceNet(parsed);
                            }}
                            placeholder="Nhập đơn giá (NET)"
                            className=" w-full flex-1 rounded border px-3 py-2"
                          />
                        </div>
                        {fieldErrors.unitPriceNet && <div className="mt-1 text-sm text-red-600">{fieldErrors.unitPriceNet}</div>}
                      </div>}

                      {/* Trạng thái thanh toán */}
                      <div>
                        <label className="block text-sm font-medium mb-1">Trạng thái thanh toán</label>
                        <select
                          value={paymentStatusValue}
                          onChange={(e) => {
                            const next = e.target.value as 'CHUA_THANH_TOAN' | 'DA_THANH_TOAN' | 'THANH_TOAN_HET';
                            setPaymentStatusValue(next);
                            if (next === 'THANH_TOAN_HET') {
                              // Auto-fill paidAmount = totalPrice (unitPrice * quantity)
                              const total = computeTotal();
                              setPaidAmount(total > 0 ? total : '');
                              setPaidAmountDisplay(total > 0 ? formatNumber(total) : '');
                              if (!paymentDateValue) {
                                setPaymentDateValue(nowDateTimeLocal());
                              }
                            } else if (next === 'DA_THANH_TOAN') {
                              if (!paymentInstallments.length) {
                                setPaymentInstallments([{ amount: '', amountDisplay: '', paymentDate: nowDateTimeLocal() }]);
                              }
                            } else {
                              setPaidAmount('');
                              setPaidAmountDisplay('');
                              setPaymentDateValue('');
                              setPaymentInstallments([]);
                            }
                          }}
                          className="w-full rounded border px-3 py-2"
                        >
                          <option value="CHUA_THANH_TOAN">Chưa thanh toán</option>
                          <option value="DA_THANH_TOAN">Đã thanh toán</option>
                          <option value="THANH_TOAN_HET">Thanh toán hết</option>
                        </select>
                      </div>

                      {paymentStatusValue === 'DA_THANH_TOAN' && (
                        <div className="col-span-2 rounded-lg border border-blue-100 bg-blue-50/40 p-4">
                          <div className="mb-3 flex items-center justify-between">
                            <div>
                              <div className="font-medium text-gray-900">Các lần thanh toán</div>
                              <div className="text-xs text-gray-500">Tối đa 7 lần thanh toán</div>
                            </div>
                            <button type="button" disabled={paymentInstallments.length >= 7}
                              onClick={() => setPaymentInstallments((current) => [...current, { amount: '', amountDisplay: '', paymentDate: nowDateTimeLocal() }])}
                              className="rounded border border-blue-300 bg-white px-3 py-1.5 text-sm font-medium text-blue-700 hover:bg-blue-50 disabled:cursor-not-allowed disabled:opacity-50">
                              + Thêm lần thanh toán
                            </button>
                          </div>
                          <div className="space-y-3">
                            {paymentInstallments.map((item, index) => (
                              <div key={index} className="grid grid-cols-[auto_1fr_1fr_auto] items-end gap-3 rounded-lg border bg-white p-3">
                                <div className="pb-2 text-sm font-semibold text-blue-700">Lần {index + 1}</div>
                                <div>
                                  <label className="mb-1 block text-xs font-medium text-gray-600">Số tiền*</label>
                                  <input type="text" value={item.amountDisplay}
                                    onChange={(e) => {
                                      const amount = parseFormattedNumber(e.target.value);
                                      setPaymentInstallments((current) => current.map((row, rowIndex) => rowIndex === index
                                        ? { ...row, amount, amountDisplay: amount === '' ? '' : formatNumber(amount) }
                                        : row));
                                      clearFieldError('paidAmount');
                                    }}
                                    placeholder="Nhập số tiền" className="w-full rounded border px-3 py-2" />
                                </div>
                                <div>
                                  <label className="mb-1 block text-xs font-medium text-gray-600">Ngày thanh toán*</label>
                                  <input type="datetime-local" value={item.paymentDate}
                                    onChange={(e) => {
                                      setPaymentInstallments((current) => current.map((row, rowIndex) => rowIndex === index ? { ...row, paymentDate: e.target.value } : row));
                                      clearFieldError('paidAmount');
                                    }}
                                    className="w-full rounded border px-3 py-2" />
                                </div>
                                <button type="button" disabled={paymentInstallments.length === 1}
                                  onClick={() => setPaymentInstallments((current) => current.filter((_, rowIndex) => rowIndex !== index))}
                                  className="mb-1 rounded px-2 py-2 text-sm font-medium text-red-600 hover:bg-red-50 disabled:opacity-40">Xóa</button>
                              </div>
                            ))}
                          </div>
                          <div className="mt-3 text-right text-sm font-semibold text-gray-700">
                            Tổng đã thanh toán: {formatNumber(paymentInstallments.reduce((sum, item) => sum + (item.amount === '' ? 0 : Number(item.amount)), 0))} ₫
                          </div>
                          {fieldErrors.paidAmount && <div className="mt-2 text-sm text-red-600">{fieldErrors.paidAmount}</div>}
                        </div>
                      )}

                      {paymentStatusValue === 'THANH_TOAN_HET' && (
                        <>
                          <div>
                            <label className="block text-sm font-medium mb-1">
                              {paymentStatusValue === 'THANH_TOAN_HET' ? 'Số tiền thanh toán (= Thành tiền)' : 'Số tiền thanh toán*'}
                            </label>
                            <input
                              type="text"
                              disabled
                              value={paidAmountDisplay || (paidAmount !== '' ? formatNumber(paidAmount) : '')}
                              onChange={(e) => {
                                const parsed = parseFormattedNumber(e.target.value);
                                setPaidAmount(parsed);
                                if (parsed !== '') {
                                  setPaidAmountDisplay(formatNumber(parsed));
                                } else {
                                  setPaidAmountDisplay('');
                                }
                                clearFieldError('paidAmount');
                              }}
                              onBlur={() => {
                                if (paidAmount !== '') {
                                  setPaidAmountDisplay(formatNumber(paidAmount));
                                } else {
                                  setPaidAmountDisplay('');
                                }
                              }}
                              onFocus={() => {
                                if (paidAmount !== '') {
                                  setPaidAmountDisplay(formatNumber(paidAmount));
                                }
                              }}
                              placeholder="Nhập số tiền đã thanh toán"
                              className={`w-full rounded border px-3 py-2 ${fieldErrors.paidAmount ? 'border-red-500' : paymentStatusValue === 'THANH_TOAN_HET' ? 'border-green-400 bg-green-50' : ''
                                }`}
                            />
                            {fieldErrors.paidAmount && <div className="mt-1 text-sm text-red-600">{fieldErrors.paidAmount}</div>}
                          </div>
                          <div>
                            <label className="block text-sm font-medium mb-1">Ngày thanh toán*</label>
                            <input
                              type="datetime-local"
                              required
                              value={paymentDateValue}
                              onChange={(e) => {
                                setPaymentDateValue(e.target.value);
                                clearFieldError('paymentDateValue');
                              }}
                              className={`w-full rounded border px-3 py-2 ${fieldErrors.paymentDateValue ? 'border-red-500' : ''
                                }`}
                            />
                            {fieldErrors.paymentDateValue && <div className="mt-1 text-sm text-red-600">{fieldErrors.paymentDateValue}</div>}
                          </div>
                        </>
                      )}

                      <div className="col-span-2 grid grid-cols-2 gap-4">
                        <div>
                          <label className="block text-sm font-medium mb-1">Ngày bắt đầu</label>
                          <input
                            type="datetime-local"
                            value={startDateValue}
                            onChange={(e) => setStartDateValue(e.target.value)}
                            className="w-full rounded border px-3 py-2"
                          />
                        </div>
                        <div>
                          <label className="block text-sm font-medium mb-1">Ngày ký hợp đồng</label>
                          <input
                            type="datetime-local"
                            value={completionDateValue}
                            onChange={(e) => {
                              setCompletionDateValue(e.target.value);
                              clearFieldError('completionDateValue');
                            }}
                            className={`w-full rounded border px-3 py-2 ${fieldErrors.completionDateValue ? 'border-red-500' : ''}`}
                          />
                          {fieldErrors.completionDateValue && <div className="mt-1 text-sm text-red-600">{fieldErrors.completionDateValue}</div>}
                        </div>
                      </div>
                      <div className="col-span-2">
                        <label className="block text-sm font-medium mb-1">Ghi chú</label>
                        <textarea
                          value={notes}
                          onChange={(e) => setNotes(e.target.value)}
                          className="w-full rounded border px-3 py-2 min-h-[100px] resize-y"
                          placeholder="Nhập ghi chú (nếu có)"
                          rows={4}
                        />
                      </div>

                      <div className="col-span-2">
                        <label className="block text-sm font-medium mb-1">File đính kèm (Word/Excel)</label>
                        <div className="space-y-2">
                          <input
                            type="file"
                            accept=".doc,.docx,.xls,.xlsx"
                            multiple
                            onChange={handleFileUpload}
                            disabled={uploadingFile || saving}
                            className="w-full text-sm file:mr-4 file:py-2 file:px-4 file:rounded file:border-0 file:text-sm file:font-semibold file:bg-blue-50 file:text-blue-700 hover:file:bg-blue-100 disabled:opacity-50 disabled:cursor-not-allowed"
                          />
                          {uploadingFile && (
                            <div className="text-sm text-gray-600">Đang upload file...</div>
                          )}
                          {attachments.length > 0 && (
                            <div className="space-y-2">
                              {attachments.map((attachment, index) => (
                                <div key={index} className="flex items-center gap-2 p-2 bg-green-50 border border-green-200 rounded">
                                  <svg className="w-5 h-5 text-green-600 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                                  </svg>
                                  <span className="flex-1 text-sm text-gray-700 truncate" title={attachment.fileName}>
                                    {attachment.fileName}
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() => window.open(attachment.url, '_blank')}
                                    className="text-sm text-blue-600 hover:text-blue-800 font-medium whitespace-nowrap"
                                    title="Mở file trong tab mới"
                                  >
                                    Mở
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleRemoveAttachment(index)}
                                    className="text-sm text-red-600 hover:text-red-800 font-medium whitespace-nowrap"
                                    title="Xóa file"
                                    disabled={uploadingFile || saving}
                                  >
                                    Xóa
                                  </button>
                                </div>
                              ))}
                            </div>
                          )}
                          <p className="text-xs text-gray-500">Hỗ trợ nhiều file Word (.doc, .docx) hoặc Excel (.xls, .xlsx), mỗi file tối đa 50MB</p>
                        </div>
                      </div>

                      <div className="col-span-2">
                        <label className="inline-flex items-center gap-2 text-sm font-medium">
                          <input
                            type="checkbox"
                            className="h-4 w-4"
                            checked={warrantyEnabled}
                            onChange={(e) => {
                              const checked = e.target.checked;
                              setWarrantyEnabled(checked);
                              if (!checked) {
                                setWarrantyStartDateValue('');
                                setWarrantyEndDateValue('');
                                setWarrantyDuration('');
                                clearFieldError('warrantyStartDateValue');
                                clearFieldError('warrantyEndDateValue');
                              }
                            }}
                          />
                          <span>Bảo hành</span>
                        </label>
                        <p className="text-xs text-gray-500 mt-1">Chỉ bật khi hợp đồng có bảo hành riêng.</p>
                      </div>

                      {warrantyEnabled && (
                        <>
                          <div>
                            <label className="block text-sm font-medium mb-1">Ngày bắt đầu bảo hành</label>
                            <input
                              type="datetime-local"
                              value={warrantyStartDateValue}
                              onChange={(e) => {
                                setWarrantyStartDateValue(e.target.value);
                                clearFieldError('warrantyStartDateValue');
                                // Reset flag khi ngày bắt đầu thay đổi để tự động tính lại
                                setIsWarrantyEndDateManuallyEdited(false);
                              }}
                              className={`w-full rounded border px-3 py-2 ${fieldErrors.warrantyStartDateValue ? 'border-red-500' : ''}`}
                            />
                            {fieldErrors.warrantyStartDateValue && <div className="mt-1 text-sm text-red-600">{fieldErrors.warrantyStartDateValue}</div>}
                          </div>
                          <div className="col-span-2">
                            <label className="block text-sm font-medium mb-1">Thời hạn bảo hành</label>
                            <input
                              type="text"
                              value={warrantyDuration}
                              onChange={(e) => {
                                setWarrantyDuration(e.target.value);
                                clearFieldError('warrantyEndDateValue');
                                // Reset flag khi thời hạn thay đổi để tự động tính lại
                                setIsWarrantyEndDateManuallyEdited(false);
                              }}
                              placeholder="Ví dụ: 1 năm 6 tháng ..."
                              className="w-50% rounded border px-3 py-2"
                            />
                            <p className="text-xs text-gray-500 mt-1">Nhập thời hạn để tự động tính ngày kết thúc</p>
                          </div>
                          <div>
                            <label className="block text-sm font-medium mb-1">Ngày hết hạn bảo hành</label>
                            <input
                              type="datetime-local"
                              value={warrantyEndDateValue}
                              onChange={(e) => {
                                setWarrantyEndDateValue(e.target.value);
                                clearFieldError('warrantyEndDateValue');
                                // Đánh dấu là người dùng đã chỉnh sửa thủ công
                                setIsWarrantyEndDateManuallyEdited(true);
                              }}
                              min={warrantyStartDateValue || undefined}
                              className={`w-full rounded border px-3 py-2 ${fieldErrors.warrantyEndDateValue ? 'border-red-500' : ''}`}
                            />
                            {fieldErrors.warrantyEndDateValue && <div className="mt-1 text-sm text-red-600">{fieldErrors.warrantyEndDateValue}</div>}
                            {!isWarrantyEndDateManuallyEdited && warrantyStartDateValue && warrantyDuration && warrantyDuration.trim() && (
                              <p className="mt-1 text-xs text-gray-500">Tự động tính từ ngày bắt đầu và thời hạn</p>
                            )}
                          </div>
                        </>
                      )}
                    </div>
                  </form>
                </div>
                {/* Footer - Fixed */}
                <div className="flex-shrink-0 px-4 sm:px-6 py-3 sm:py-4 border-t border-gray-200 bg-gray-50 rounded-b-xl">
                  <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 justify-between">
                    <div className="text-sm text-gray-600">Thành tiền: <span className="font-semibold">{computeTotal() > 0 ? computeTotal().toLocaleString() + ' ₫' : '—'}</span></div>
                    <div className="flex items-center gap-3">
                      <button
                        type="button"
                        onClick={() => {
                          if (!saving) {
                            const wasEditing = Boolean(editingId);
                            setShowModal(false);
                            setEditingId(null);
                            setFieldErrors({});
                            setLastEdited(null);
                            // Reset flag khi đóng modal
                            setIsWarrantyEndDateManuallyEdited(false);
                            // Clear attachments when canceling create mode (not edit mode)
                            // In edit mode, attachments are loaded from server, so we reload them when reopening
                            if (!wasEditing) {
                              setAttachments([]);
                            }
                          }
                        }}
                        className="px-4 py-2 border rounded hover:bg-gray-50 transition"
                      >
                        Hủy
                      </button>
                      <button type="submit" form="business-form" disabled={saving} className={`px-4 py-2 rounded text-white transition ${saving ? 'bg-gray-400 cursor-not-allowed' : 'bg-blue-600 hover:bg-blue-700'}`}>{saving ? 'Đang lưu...' : (editingId ? 'Cập nhật' : 'Lưu')}</button>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          <div>
            <div style={{ display: contractView ? 'none' : undefined }} className="rounded-2xl border border-gray-200 bg-white dark:border-gray-800 dark:bg-white/[0.03]">
              <div className="px-6 py-5 border-b border-gray-200 dark:border-gray-800">
                <h3 className="text-base font-medium text-gray-800 dark:text-white/90">
                  Danh sách Kinh doanh
                </h3>
              </div>
              <StickyTableFooter
                footer={
                  <div className="px-6 py-4 border-t border-gray-200 dark:border-gray-800">
                    <Pagination
                      currentPage={currentPage}
                      totalPages={totalPages}
                      totalItems={totalItems}
                      itemsPerPage={itemsPerPage}
                      onPageChange={(p) => setCurrentPage(p)}
                      onItemsPerPageChange={(s) => { setItemsPerPage(s); setCurrentPage(0); }}
                      showItemsPerPage={true}
                    />
                  </div>
                }
              >
                  <table className="w-full divide-y divide-gray-200 dark:divide-gray-800">
                    <thead className="relative z-30 bg-gray-50 dark:bg-gray-800">
                      <tr>
                        <th className="whitespace-nowrap px-4 py-3 text-center text-xs font-semibold uppercase tracking-wider text-gray-600 dark:text-gray-400">STT</th>
                        <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider text-gray-600 dark:text-gray-400">Bệnh viện</th>
                        <th className="min-w-[160px] px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider text-gray-600 dark:text-gray-400">Đơn vị tài trợ</th>
                        <th className="whitespace-nowrap px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider text-gray-600 dark:text-gray-400">Đơn giá</th>
                        <th
                          aria-sort={sortField === 'totalPrice' ? (sortDirection === 'asc' ? 'ascending' : 'descending') : 'none'}
                          className="whitespace-nowrap px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider text-gray-600 dark:text-gray-400"
                        >
                          <button
                            type="button"
                            onClick={() => handleSort('totalPrice')}
                            className="group inline-flex w-full items-center gap-1.5 text-left hover:text-blue-600 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2 dark:hover:text-blue-400"
                            title={`Sắp xếp Tổng tiền ${sortField === 'totalPrice' && sortDirection === 'asc' ? 'giảm dần' : 'tăng dần'}`}
                          >
                            <span>Tổng tiền</span>
                            {renderSortIndicator('totalPrice')}
                          </button>
                        </th>
                        <th
                          aria-sort={sortField === 'totalDebt' ? (sortDirection === 'asc' ? 'ascending' : 'descending') : 'none'}
                          className="whitespace-nowrap px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider text-gray-600 dark:text-gray-400"
                        >
                          <button
                            type="button"
                            onClick={() => handleSort('totalDebt')}
                            className="group inline-flex w-full items-center gap-1.5 text-left hover:text-blue-600 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2 dark:hover:text-blue-400"
                            title={`Sắp xếp Tổng công nợ ${sortField === 'totalDebt' && sortDirection === 'asc' ? 'giảm dần' : 'tăng dần'}`}
                          >
                            <span>Tổng công nợ</span>
                            {renderSortIndicator('totalDebt')}
                          </button>
                        </th>
                        <th
                          aria-sort={sortField === 'quantity' ? (sortDirection === 'asc' ? 'ascending' : 'descending') : 'none'}
                          className="whitespace-nowrap px-4 py-3 text-center text-xs font-semibold uppercase tracking-wider text-gray-600 dark:text-gray-400"
                        >
                          <button
                            type="button"
                            onClick={() => handleSort('quantity')}
                            className="group inline-flex w-full items-center justify-center gap-1.5 hover:text-blue-600 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2 dark:hover:text-blue-400"
                            title={`Sắp xếp Tổng số lượng ${sortField === 'quantity' && sortDirection === 'asc' ? 'giảm dần' : 'tăng dần'}`}
                          >
                            <span>Tổng số lượng</span>
                            {renderSortIndicator('quantity')}
                          </button>
                        </th>
                        <th className="whitespace-nowrap px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider text-gray-600 dark:text-gray-400">Mã hợp đồng</th>
                        <th className="whitespace-nowrap px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider text-gray-600 dark:text-gray-400">Người phụ trách</th>
                        <th className="whitespace-nowrap px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider text-gray-600 dark:text-gray-400">Phần cứng</th>
                        <th className="whitespace-nowrap px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider text-gray-600 dark:text-gray-400">Giao hàng</th>
                        <th className="whitespace-nowrap px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider text-gray-600 dark:text-gray-400">Trạng thái</th>
                        <th className="whitespace-nowrap px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider text-gray-600 dark:text-gray-400">Bảo hành</th>
                        <th className="sticky right-0 z-10 whitespace-nowrap border-l border-gray-200 bg-gray-50 px-4 py-3 text-center text-xs font-semibold uppercase tracking-wider text-gray-600 shadow-[-4px_0_8px_-2px_rgba(0,0,0,0.06)] dark:border-gray-700 dark:bg-gray-800/50 dark:text-gray-400 dark:shadow-[-4px_0_8px_-2px_rgba(0,0,0,0.3)]">
                          Thao tác
                        </th>
                      </tr>
                      {/* Dòng Tổng ở đầu danh sách */}
                      {items.length > 0 && (
                        <tr className="bg-blue-50 font-semibold text-gray-900 dark:bg-blue-950 dark:text-gray-100 border-b border-gray-200 dark:border-gray-700/60">
                          {/* STT */}
                          <td className="whitespace-nowrap px-4 py-3 text-center text-sm font-bold text-gray-900 dark:text-white">
                            Tổng
                          </td>
                          {/* Bệnh viện */}
                          <td className="px-4 py-3"></td>
                          {/* Đơn vị tài trợ */}
                          <td className="px-4 py-3"></td>
                          {/* Đơn giá */}
                          <td className="whitespace-nowrap px-4 py-3"></td>
                          {/* Tổng tiền */}
                          <td className="whitespace-nowrap px-4 py-3 text-left text-sm font-bold text-gray-900 dark:text-white">
                            {totals.totalPrice > 0 ? totals.totalPrice.toLocaleString('vi-VN') + ' ₫' : '0 ₫'}
                          </td>
                          {/* Tổng công nợ */}
                          <td className="whitespace-nowrap px-4 py-3 text-left text-sm font-bold text-red-600 dark:text-red-400">
                            {totals.totalDebt > 0 ? totals.totalDebt.toLocaleString('vi-VN') + ' ₫' : '0 ₫'}
                          </td>
                          {/* Tổng số lượng */}
                          <td className="whitespace-nowrap px-4 py-3 text-center text-sm font-bold text-gray-900 dark:text-white">
                            {totals.quantity.toLocaleString('vi-VN')}
                          </td>
                          {/* Mã hợp đồng */}
                          <td className="whitespace-nowrap px-4 py-3"></td>
                          {/* Người phụ trách */}
                          <td className="whitespace-nowrap px-4 py-3"></td>
                          {/* Phần cứng */}
                          <td className="whitespace-nowrap px-4 py-3"></td>
                          {/* Giao hàng */}
                          <td className="whitespace-nowrap px-4 py-3"></td>
                          {/* Trạng thái */}
                          <td className="whitespace-nowrap px-4 py-3"></td>
                          {/* Bảo hành */}
                          <td className="whitespace-nowrap px-4 py-3"></td>
                          {/* Thao tác */}
                          <td className="sticky right-0 z-10 whitespace-nowrap border-l border-blue-100/60 bg-blue-50 px-4 py-3 text-center dark:border-gray-700 dark:bg-slate-800/90 shadow-[-4px_0_8px_-2px_rgba(0,0,0,0.06)] dark:shadow-[-4px_0_8px_-2px_rgba(0,0,0,0.3)]"></td>
                        </tr>
                      )}
                    </thead>
                    <tbody className="divide-y divide-gray-200 dark:divide-gray-800">
                      {items.length === 0 ? (
                        <tr>
                          <td colSpan={14} className="px-3 py-12 text-center text-gray-500 dark:text-gray-400">
                            <div className="flex flex-col items-center">
                              <svg className="mb-3 h-12 w-12 text-gray-300" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.5" d="M20 13V6a2 2 0 00-2-2H6a2 2 0 00-2 2v7m16 0v5a2 2 0 01-2 2H6a2 2 0 01-2-2v-5m16 0h-2.586a1 1 0 00-.707.293l-2.414 2.414a1 1 0 01-.707.293h-3.172a1 1 0 01-.707-.293l-2.414-2.414A1 1 0 006.586 13H4" />
                              </svg>
                              <span className="text-sm">Không có dữ liệu</span>
                            </div>
                          </td>
                        </tr>
                      ) : (
                        items.map((it, index) => {
                          const stt = currentPage * itemsPerPage + index + 1;
                          return (
                            <tr
                              key={it.id}
                              className="group transition hover:bg-gray-50 dark:hover:bg-gray-800/50"
                              onMouseEnter={() => setHoveredId(it.id)}
                              onMouseLeave={() => setHoveredId(null)}
                            >
                              {/* STT */}
                              <td className="whitespace-nowrap px-4 py-3 text-center text-sm text-gray-700 dark:text-gray-300">
                                {stt}
                              </td>
                              {/* Bệnh viện */}
                              <td className="min-w-[180px] px-4 py-3">
                                <div className="text-sm font-medium text-gray-900 dark:text-gray-100">
                                  {it.hospital?.label ?? '—'}
                                </div>
                              {it.hospitalPhone && (
                                  <div className="text-xs text-gray-500 mt-0.5">{it.hospitalPhone}</div>
                                )}
                              </td>
                              {/* Đơn vị tài trợ */}
                              <td className="min-w-[160px] px-4 py-3 text-sm text-gray-700 dark:text-gray-300">
                                {it.bankName || '—'}
                              </td>
                              {/* Đơn giá */}
                              <td className="whitespace-nowrap px-4 py-3 text-left text-sm text-gray-700 dark:text-gray-300">
                                {it.unitPrice != null ? it.unitPrice.toLocaleString('vi-VN') + ' ₫' : '—'}
                              </td>
                              {/* Tổng tiền */}
                              <td className="whitespace-nowrap px-4 py-3 text-left text-sm font-semibold text-gray-900 dark:text-white">
                                {it.totalPrice != null ? it.totalPrice.toLocaleString('vi-VN') + ' ₫' : '—'}
                              </td>
                              {/* Tổng công nợ */}
                              <td className="whitespace-nowrap px-4 py-3 text-left text-sm text-gray-700 dark:text-gray-300">
                                {(() => {
                                  const total = it.totalPrice ?? 0;
                                  const paid = (typeof it.paidAmount === 'number' ? it.paidAmount : 0);
                                  const remaining = total - paid;
                                  if (total === 0 && paid === 0) return '—';
                                  return (
                                    <span className={remaining <= 0 ? 'text-green-600 font-semibold' : 'text-red-600 font-semibold'}>
                                      {remaining <= 0 ? '0 ₫' : remaining.toLocaleString('vi-VN') + ' ₫'}
                                    </span>
                                  );
                                })()}
                              </td>
                              {/* Tổng số lượng kiosk của viện */}
                              <td className="whitespace-nowrap px-4 py-3 text-center text-sm font-semibold text-gray-700 dark:text-gray-300">
                                {it.quantity ?? '—'}
                              </td>
                              {/* Mã hợp đồng */}
                              <td className="whitespace-nowrap px-4 py-3">
                                <span className="text-sm font-medium text-blue-600 dark:text-blue-400">
                                  {it.name ?? '—'}
                                </span>
                              </td>
                              {/* Người phụ trách */}
                              <td className="whitespace-nowrap px-4 py-3 min-w-[140px]">
                                <div className="text-sm text-gray-700 dark:text-gray-300">
                                  <div className="font-medium">{it.picUser?.label ?? '—'}</div>
                                  {it.picUser?.subLabel && (
                                    <div className="text-xs text-gray-500">{it.picUser.subLabel}</div>
                                  )}
                                </div>
                              </td>
                              {/* Phần cứng */}
                              <td className="whitespace-nowrap px-4 py-3 text-sm text-gray-700 dark:text-gray-300">
                                {it.hardware?.label ?? '—'}
                              </td>
                              {/* Giao hàng */}
                              <td className="whitespace-nowrap px-4 py-3">
                                {it.deliveryDates?.length ? (
                                  <div className="flex flex-col items-start gap-1">
                                    {it.deliveryDates.map((date, deliveryIndex) => (
                                      <span key={`${date}-${deliveryIndex}`} className="inline-flex items-center rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-medium text-emerald-800">
                                        {deliveryIndex === 0 ? 'Giao hàng' : `Giao hàng lần ${deliveryIndex + 1}`} ({formatDateShort(date)})
                                      </span>
                                    ))}
                                  </div>
                                ) : (
                                  <span className="inline-flex items-center rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-medium text-amber-800">Chưa giao</span>
                                )}
                              </td>
                              {/* Trạng thái */}
                              <td className="whitespace-nowrap px-4 py-3">
                                <div className="flex flex-col gap-1">
                                  {renderStatusBadge(it.status)}
                                  {it.implementationCompleted && (it.status ?? '').toUpperCase() === 'CONTRACTED' && (
                                    <span className="inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium bg-emerald-100 text-emerald-700">
                                      Đã nghiệm thu
                                    </span>
                                  )}
                                </div>
                              </td>

                              {/* Bảo hành */}
                              <td className="whitespace-nowrap px-4 py-3">
                                <div className="flex flex-col gap-1">
                                  {it.warrantyEndDate ? (
                                    <span className="text-sm text-gray-700 dark:text-gray-300">{formatDateShort(it.warrantyEndDate)}</span>
                                  ) : (
                                    <span className="text-sm text-gray-400">—</span>
                                  )}
                                  {renderWarrantyStatusBadge(it.warrantyEndDate)}
                                </div>
                              </td>
                              {/* Thao tác (sticky right so no horizontal scroll needed) */}
                              <td className="sticky right-0 z-10 whitespace-nowrap border-l border-gray-200 bg-white px-4 py-3 shadow-[-4px_0_8px_-2px_rgba(0,0,0,0.06)] transition-colors group-hover:bg-gray-50 dark:border-gray-700 dark:bg-white/[0.03] dark:shadow-[-4px_0_8px_-2px_rgba(0,0,0,0.3)] dark:group-hover:bg-gray-800/50">
                                <div className="flex items-center justify-center gap-1">
                                  <button
                                    title="Xem chi tiết"
                                    onClick={() => openView(it)}
                                    className="rounded-lg p-1.5 text-gray-500 transition hover:bg-blue-100 hover:text-blue-600"
                                  >
                                    <EyeIcon style={{ width: 18, height: 18 }} />
                                  </button>
                                  {canManage && (
                                    <button
                                      title="Sửa"
                                      onClick={() => openEditModal(it.id)}
                                      className="rounded-lg p-1.5 text-gray-500 transition hover:bg-yellow-100 hover:text-orange-600"
                                    >
                                      <PencilIcon style={{ width: 18, height: 18 }} />
                                    </button>
                                  )}
                                  {canManage && !(it.status === 'CONTRACTED' && !isSuperAdmin) && (
                                    <button
                                      title="Xóa"
                                      onClick={() => { if (it.status === 'CONTRACTED' && !isSuperAdmin) { setToast({ message: 'Không thể xóa dự án đã ký hợp đồng', type: 'error' }); return; } handleDelete(it.id); }}
                                      disabled={deletingId === it.id}
                                      className={`rounded-lg p-1.5 transition ${deletingId === it.id ? 'text-gray-400 cursor-not-allowed' : 'text-gray-500 hover:bg-red-100 hover:text-red-600'}`}
                                    >
                                      <TrashBinIcon style={{ width: 18, height: 18 }} />
                                    </button>
                                  )}
                                </div>
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
              </StickyTableFooter>
            </div>
          </div>
        </div>
      )}
      {/* Detail modal */}
      {viewItem && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 backdrop-blur-sm" onMouseDown={(e) => e.target === e.currentTarget && closeView()}>
          <div className="absolute inset-0 bg-black/50" />
          <div className="relative bg-white rounded-xl shadow-lg w-full max-w-4xl max-h-[95vh] flex flex-col">
            {/* Header - Fixed */}
            <div className="flex-shrink-0 px-4 sm:px-6 pt-4 sm:pt-6 pb-3 border-b border-gray-200">
              <h3 className="text-lg sm:text-xl font-semibold">Chi tiết hợp đồng kinh doanh {formatBusinessId(viewItem.id)}</h3>
            </div>
            {/* Content - Scrollable */}
            <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-6">
              <div className="space-y-5">
                {/* General Info Section */}
                <div>
                  <h4 className="text-xs font-semibold text-black uppercase tracking-wider mb-3">Thông tin chung</h4>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <DetailField label="Mã hợp đồng" value={viewItem.name} />
                    <DetailField label="Bệnh viện" value={viewItem.hospital?.label} />
                    {viewItem.hospitalPhone && <DetailField label="Điện thoại" value={viewItem.hospitalPhone} />}
                    {viewItem.hardware?.label && <DetailField label="Phần cứng" value={viewItem.hardware.label} />}
                    <DetailField
                      label="Người phụ trách"
                      value={viewItem.picUser?.label ? (
                        <div>
                          <div className="font-medium text-gray-900">{viewItem.picUser.label}</div>
                          {viewItem.picUser.subLabel && (
                            <div className="text-sm text-gray-500 mt-0.5">{viewItem.picUser.subLabel}</div>
                          )}
                        </div>
                      ) : null}
                    />
                    <DetailField
                      label="Trạng thái"
                      value={viewItem.status ? (
                        <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium ${viewItem.status === 'CONTRACTED' ? 'bg-green-100 text-green-800' :
                          viewItem.status === 'CARING' ? 'bg-blue-100 text-blue-800' :
                            'bg-gray-100 text-gray-800'
                          }`}>
                          {statusLabel(viewItem.status)}
                        </span>
                      ) : null}
                    />
                    {viewItem.bankName && <DetailField label="Đơn vị tài trợ" value={viewItem.bankName} />}
                    {viewItem.bankContactPerson && <DetailField label="Liên hệ đơn vị tài trợ" value={viewItem.bankContactPerson} />}
                  </div>
                </div>
                <hr className="my-3 border-gray-200" />

                {/* Financials Section */}
                <div>
                  <h4 className="text-xs font-semibold text-black uppercase tracking-wider mb-3">Thông tin tài chính</h4>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {viewItem.quantity != null && (
                      <DetailField label="Số lượng Kiosk" value={<span className="font-semibold text-gray-900">{viewItem.quantity}</span>} />
                    )}
                    {viewItem.unitPrice != null && (
                      <DetailField
                        label="Đơn giá 1 sản phẩm"
                        value={<span className="font-semibold text-gray-900">{viewItem.unitPrice.toLocaleString()} VND</span>}
                      />
                    )}
                    {viewItem.unitPriceNet != null && (
                      <DetailField
                        label="Đơn giá (NET)"
                        value={<span className="font-semibold text-gray-900">{viewItem.unitPriceNet.toLocaleString()} VND</span>}
                      />
                    )}
                    {viewItem.totalPrice != null && (
                      <DetailField
                        label="Thành tiền"
                        value={<span className="font-semibold text-lg text-gray-900">{viewItem.totalPrice.toLocaleString()} VND</span>}
                      />
                    )}
                    {viewItem.commission != null && (
                      <DetailField
                        label="Chăm sóc khách hàng"
                        value={
                          <div>
                            <span className="font-semibold text-gray-900">{Math.round(Number(viewItem.commission)).toLocaleString()} VND</span>
                          </div>
                        }
                      />
                    )}
                    <DetailField
                      label="Trạng thái thanh toán"
                      value={
                        <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium ${viewItem.paymentStatus === 'THANH_TOAN_HET' ? 'bg-emerald-100 text-emerald-800' :
                          viewItem.paymentStatus === 'DA_THANH_TOAN' ? 'bg-green-100 text-green-700' :
                            'bg-gray-100 text-gray-700'
                          }`}>
                          {viewItem.paymentStatus === 'THANH_TOAN_HET' ? 'Thanh toán hết' :
                            viewItem.paymentStatus === 'DA_THANH_TOAN' ? 'Đã thanh toán' : 'Chưa thanh toán'}
                        </span>
                      }
                    />
                    {typeof viewItem.paidAmount === 'number' && viewItem.paidAmount > 0 && (
                      <DetailField
                        label="Đã thanh toán"
                        value={<span className="font-semibold text-gray-900">{viewItem.paidAmount.toLocaleString('vi-VN')} ₫</span>}
                      />
                    )}
                    {viewItem.paymentDate && (
                      <DetailField
                        label="Ngày thanh toán gần nhất"
                        value={<span className="font-semibold text-gray-900">{formatDateShort(viewItem.paymentDate)}</span>}
                      />
                    )}
                    {(() => {
                      const total = viewItem.totalPrice ?? 0;
                      const paid = typeof viewItem.paidAmount === 'number' ? viewItem.paidAmount : 0;
                      const remaining = total - paid;
                      return (
                        <DetailField
                          label="Còn lại"
                          value={
                            <span className={`font-semibold ${remaining <= 0 ? 'text-green-600' : 'text-red-600'}`}>
                              {remaining <= 0 ? '0 ₫' : remaining.toLocaleString('vi-VN') + ' ₫'}
                            </span>
                          }
                        />
                      );
                    })()}
                  </div>

                  {(() => {
                    const installments = viewItem.paymentInstallments?.length
                      ? viewItem.paymentInstallments
                      : (typeof viewItem.paidAmount === 'number' && viewItem.paidAmount > 0 && viewItem.paymentDate
                        ? [{ installmentNumber: 1, amount: viewItem.paidAmount, paymentDate: viewItem.paymentDate }]
                        : []);
                    if (!installments.length) return null;
                    return (
                      <div className="mt-5 rounded-lg border border-blue-100 bg-blue-50/40 p-4">
                        <div className="mb-3 flex items-center justify-between">
                          <h5 className="text-sm font-semibold text-gray-900">Các lần thanh toán</h5>
                          <span className="text-xs font-medium text-gray-500">{installments.length}/7 lần</span>
                        </div>
                        <div className="overflow-hidden rounded-lg border border-gray-200 bg-white">
                          <div className="grid grid-cols-[90px_1fr_1fr] bg-gray-50 px-3 py-2 text-xs font-semibold uppercase tracking-wide text-gray-500">
                            <span>Lần</span>
                            <span>Số tiền</span>
                            <span>Ngày thanh toán</span>
                          </div>
                          {installments.map((payment, index) => (
                            <div key={payment.id ?? index} className="grid grid-cols-[90px_1fr_1fr] border-t border-gray-100 px-3 py-3 text-sm">
                              <span className="font-semibold text-blue-700">Lần {payment.installmentNumber || index + 1}</span>
                              <span className="font-semibold text-gray-900">{Number(payment.amount).toLocaleString('vi-VN')} ₫</span>
                              <span className="text-gray-700">{formatPaymentDateTime(payment.paymentDate)}</span>
                            </div>
                          ))}
                        </div>
                      </div>
                    );
                  })()}
                </div>
                <hr className="my-3 border-gray-200" />

                {/* Timeline Section */}
                <div>
                  <h4 className="text-xs font-semibold text-black uppercase tracking-wider mb-3">Timeline</h4>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                    {viewItem.startDate && <DetailField label="Ngày bắt đầu" value={formatDateShort(viewItem.startDate)} />}
                    {viewItem.completionDate && <DetailField label="Ngày ký hợp đồng" value={formatDateShort(viewItem.completionDate)} />}
                    {viewItem.warrantyStartDate && <DetailField label="Ngày bắt đầu bảo hành" value={formatDateShort(viewItem.warrantyStartDate)} />}
                    {viewItem.warrantyEndDate && <DetailField label="Ngày hết hạn bảo hành" value={formatDateShort(viewItem.warrantyEndDate)} />}
                  </div>
                </div>
                <hr className="my-3 border-gray-200" />

                {/* Audit information */}
                <div>
                  <h4 className="mb-3 text-xs font-semibold uppercase tracking-wider text-black">Thông tin hệ thống</h4>
                  <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                    <DetailField label="Người tạo" value={renderAuditUser(viewItem.createdBy)} />
                    <DetailField label="Thời gian tạo" value={<span>{formatPaymentDateTime(viewItem.createdAt)}</span>} />
                    <DetailField label="Người cập nhật" value={renderAuditUser(viewItem.updatedBy)} />
                    <DetailField label="Thời gian cập nhật" value={<span>{formatPaymentDateTime(viewItem.updatedAt)}</span>} />
                  </div>
                  {(!viewItem.createdBy || !viewItem.updatedBy) && (
                    <p className="mt-3 text-xs text-gray-500">
                      Dấu — cho biết hợp đồng được tạo trước khi hệ thống bắt đầu ghi nhận người tạo/người cập nhật.
                    </p>
                  )}
                </div>
                <hr className="my-3 border-gray-200" />

                {/* Delivery history */}
                <div>
                  <h4 className="mb-2 text-xs font-semibold uppercase tracking-wider text-black">Chi tiết giao hàng</h4>
                  {viewItem.deliveries?.length ? (
                    <div className="grid gap-2 md:grid-cols-2">
                      {viewItem.deliveries.map((delivery, deliveryIndex) => (
                        <div key={delivery.id} className="rounded-md border border-emerald-200 bg-emerald-50/50 px-3 py-2">
                          <div className="text-sm font-semibold text-emerald-800">
                            {deliveryIndex === 0 ? 'Giao hàng' : `Giao hàng lần ${deliveryIndex + 1}`} ({formatDateShort(delivery.deliveryDate)})
                          </div>
                          <div className="mt-1.5 space-y-1">
                            {delivery.allocations.map((allocation, allocationIndex) => (
                              <div key={`${allocation.poCode}-${allocationIndex}`} className="rounded border border-gray-100 bg-white px-2 py-1.5 text-xs text-gray-700">
                                <div><span className="font-semibold text-blue-700">PO: {allocation.poCode}</span> · SL: {allocation.quantity}</div>
                                <div className="mt-0.5 truncate font-medium text-orange-600" title={allocation.serialNumbers?.join(', ')}>
                                  <span>Seri: </span>
                                  {allocation.serialNumbers?.length ? allocation.serialNumbers.join(', ') : 'Chưa ghi nhận'}
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <span className="inline-flex items-center rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-800">Chưa giao</span>
                  )}
                </div>
              </div>

              {/* Notes Section - Full Width */}
              {viewItem.notes && (
                <div className="mt-5 pt-4 border-t border-gray-200">
                  <div className="bg-gray-50 rounded-lg p-4">
                    <h4 className="text-xs font-semibold text-gray-500 uppercase tracking-wider mb-3">Ghi chú</h4>
                    <div className="text-sm text-gray-800 whitespace-pre-wrap leading-relaxed">{viewItem.notes}</div>
                  </div>
                </div>
              )}

              {/* Attachments Section - Full Width */}
              {viewItem.attachments && viewItem.attachments.length > 0 && (
                <div className="mt-5 pt-4 border-t border-gray-200">
                  <div className="bg-gray-50 rounded-lg p-4">
                    <h4 className="text-xs font-semibold text-gray-500 uppercase tracking-wider mb-3">
                      File đính kèm ({viewItem.attachments.length})
                    </h4>
                    <div className="space-y-2">
                      {viewItem.attachments.map((attachment, index) => (
                        <div key={index} className="flex items-center gap-3 p-3 bg-white border border-gray-200 rounded-lg hover:border-gray-300 transition-colors">
                          <svg className="w-6 h-6 text-blue-600 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                          </svg>
                          <div className="flex-1 min-w-0">
                            <div className="text-sm font-medium text-gray-900 truncate" title={attachment.fileName}>
                              {attachment.fileName || `File ${index + 1}`}
                            </div>
                            <div className="text-xs text-gray-500">Word/Excel</div>
                          </div>
                          <button
                            type="button"
                            onClick={() => window.open(attachment.url, '_blank')}
                            className="px-3 py-1.5 text-sm font-medium text-blue-600 bg-blue-50 hover:bg-blue-100 rounded transition-colors whitespace-nowrap"
                          >
                            Mở file
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              const link = document.createElement('a');
                              link.href = attachment.url;
                              link.download = attachment.fileName || `attachment-${index + 1}`;
                              document.body.appendChild(link);
                              link.click();
                              document.body.removeChild(link);
                            }}
                            className="px-3 py-1.5 text-sm font-medium text-green-600 bg-green-50 hover:bg-green-100 rounded transition-colors whitespace-nowrap"
                          >
                            Tải xuống
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              )}
            </div>
            {/* Footer - Fixed */}
            <div className="flex-shrink-0 px-4 sm:px-6 py-3 sm:py-4 border-t border-gray-200 bg-gray-50 rounded-b-xl">
              <div className="flex justify-end">
                <button onClick={closeView} className="px-4 py-2 bg-indigo-600 text-white rounded hover:bg-indigo-700 transition">Đóng</button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default BusinessPage;

// View modal (rendered by parent when viewItem is set) -- keep outside main component tree
