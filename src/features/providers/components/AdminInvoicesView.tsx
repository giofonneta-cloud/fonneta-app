'use client';

import { useState, useEffect } from 'react';
import { secureDocUrl } from '@/lib/documents/documentUrl';
import { providerInvoiceService } from '../services/providerInvoiceService';
import { ProviderInvoice, InvoiceStatus } from '../types/provider.types';
import { projectService } from '@/features/projects/services/projectService';
import { Project } from '@/features/projects/types/project.types';
import { EXPENSE_CATEGORIES } from '@/shared/constants/expenses';
import {
    Loader2, FileText, Download, CheckCircle, XCircle, Clock,
    DollarSign, Filter, Search, RotateCcw, Eye, MessageSquare, TrendingUp,
    ExternalLink, FileCheck, ShieldCheck, Truck, Plus
} from 'lucide-react';
import { AdminCreateInvoiceModal } from './AdminCreateInvoiceModal';
import { useResizableColumns } from '@/shared/hooks/useResizableColumns';
import { DEFAULT_PAYMENT_TERM_DAYS, formatLongDateES, paymentDueDateISO } from '@/shared/lib/paymentTerm';

const STATUS_CONFIG = {
    'pendiente': { icon: Clock, color: 'text-yellow-600', bg: 'bg-yellow-50', border: 'border-yellow-200', label: 'Pendiente' },
    'en_revision': { icon: Clock, color: 'text-blue-600', bg: 'bg-blue-50', border: 'border-blue-200', label: 'En Revisión' },
    'aprobado': { icon: CheckCircle, color: 'text-green-600', bg: 'bg-green-50', border: 'border-green-200', label: 'Aprobado' },
    'pagado': { icon: DollarSign, color: 'text-emerald-600', bg: 'bg-emerald-50', border: 'border-emerald-200', label: 'Pagado' },
    'rechazado': { icon: XCircle, color: 'text-red-600', bg: 'bg-red-50', border: 'border-red-200', label: 'Rechazado' },
    'devuelto': { icon: RotateCcw, color: 'text-orange-600', bg: 'bg-orange-50', border: 'border-orange-200', label: 'Devuelto' }
};

interface InvoiceWithProvider extends ProviderInvoice {
    provider?: {
        id: string;
        business_name: string;
        document_type: string;
        document_number: string;
    };
}

const INITIAL_WIDTHS = [120, 220, 180, 140, 120, 160, 100];

export function AdminInvoicesView() {
    const { widths, startResize } = useResizableColumns(INITIAL_WIDTHS);
    const [invoices, setInvoices] = useState<InvoiceWithProvider[]>([]);
    const [projects, setProjects] = useState<Project[]>([]);
    const [isLoading, setIsLoading] = useState(true);
    const [filterStatus, setFilterStatus] = useState<InvoiceStatus | 'all'>('all');
    const [searchTerm, setSearchTerm] = useState('');
    const [selectedInvoice, setSelectedInvoice] = useState<InvoiceWithProvider | null>(null);
    const [showCreateModal, setShowCreateModal] = useState(false);
    const [isUpdating, setIsUpdating] = useState(false);
    const [updateData, setUpdateData] = useState({
        status: 'pendiente' as InvoiceStatus,
        admin_notes: '',
        payment_date: '',
        project_id: '',
        categoria: '',
        cost_center: '',
        plazo_pago: DEFAULT_PAYMENT_TERM_DAYS
    });

    useEffect(() => {
        Promise.all([loadInvoices(), loadProjects()]);
    }, []);

    useEffect(() => {
        if (selectedInvoice) {
            setUpdateData({
                status: selectedInvoice.status,
                admin_notes: selectedInvoice.admin_notes || '',
                payment_date: selectedInvoice.payment_date || '',
                project_id: selectedInvoice.project_id || '',
                categoria: selectedInvoice.categoria || '',
                cost_center: selectedInvoice.cost_center || '',
                plazo_pago: selectedInvoice.plazo_pago || DEFAULT_PAYMENT_TERM_DAYS
            });
        }
    }, [selectedInvoice]);

    const loadInvoices = async () => {
        try {
            setIsLoading(true);
            const data = await providerInvoiceService.getAllInvoices();
            setInvoices(data as InvoiceWithProvider[]);
        } catch (err: any) {
            console.error('Error al cargar facturas:', err);
        } finally {
            setIsLoading(false);
        }
    };

    const loadProjects = async () => {
        try {
            const data = await projectService.getProjects();
            setProjects(data);
        } catch (err) {
            console.error('Error loading projects:', err);
        }
    };

    const handleUpdateStatus = async () => {
        if (!selectedInvoice) return;

        // Sin proyecto no se genera el gasto en Finanzas
        if ((updateData.status === 'aprobado' || updateData.status === 'pagado') && !updateData.project_id) {
            alert('Selecciona el proyecto antes de aprobar o marcar como pagada: sin proyecto la factura no aparece en Gastos.');
            return;
        }

        setIsUpdating(true);
        try {
            await providerInvoiceService.updateInvoiceStatus(
                selectedInvoice.id,
                updateData.status,
                updateData.admin_notes || undefined,
                updateData.payment_date || undefined,
                updateData.project_id || undefined,
                updateData.categoria || undefined,
                updateData.plazo_pago,
                updateData.cost_center || undefined
            );
            await loadInvoices();
            setSelectedInvoice(null);
        } catch (err: any) {
            console.error('Error al actualizar factura:', err);
            alert('Error al actualizar factura');
        } finally {
            setIsUpdating(false);
        }
    };

    const filteredInvoices = invoices.filter(invoice => {
        const matchesStatus = filterStatus === 'all' || invoice.status === filterStatus;
        const matchesSearch = !searchTerm ||
            invoice.invoice_number.toLowerCase().includes(searchTerm.toLowerCase()) ||
            invoice.provider?.business_name.toLowerCase().includes(searchTerm.toLowerCase());
        return matchesStatus && matchesSearch;
    });

    if (isLoading) {
        return (
            <div className="flex items-center justify-center min-h-[400px]">
                <Loader2 className="w-12 h-12 text-blue-500 animate-spin" />
            </div>
        );
    }

    return (
        <div className="space-y-6">
            {/* Filters */}
            <div className="bg-white rounded-3xl border border-gray-100 p-6 shadow-sm">
                <div className="flex items-end justify-between gap-4 flex-wrap">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6 flex-1">
                    <div className="relative">
                        <label className="text-xs font-black text-gray-400 uppercase tracking-wider block mb-2 px-1">Buscar Factura</label>
                        <div className="relative">
                            <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                            <input
                                type="text"
                                placeholder="Número o proveedor..."
                                className="w-full pl-11 pr-4 py-3 bg-gray-50 border border-transparent rounded-2xl focus:bg-white focus:ring-4 focus:ring-blue-500/10 focus:border-blue-500 outline-none transition-all font-medium"
                                value={searchTerm}
                                onChange={(e) => setSearchTerm(e.target.value)}
                            />
                        </div>
                    </div>
                    <div>
                        <label className="text-xs font-black text-gray-400 uppercase tracking-wider block mb-2 px-1">Estado</label>
                        <div className="relative">
                            <Filter className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                            <select
                                className="w-full pl-11 pr-4 py-3 bg-gray-50 border border-transparent rounded-2xl focus:bg-white focus:ring-4 focus:ring-blue-500/10 focus:border-blue-500 outline-none transition-all font-medium appearance-none"
                                value={filterStatus}
                                onChange={(e) => setFilterStatus(e.target.value as InvoiceStatus | 'all')}
                            >
                                <option value="all">Todos los estados</option>
                                {Object.entries(STATUS_CONFIG).map(([key, config]) => (
                                    <option key={key} value={key}>{config.label}</option>
                                ))}
                            </select>
                        </div>
                    </div>
                </div>
                <button
                    onClick={() => setShowCreateModal(true)}
                    className="flex items-center gap-2 px-5 py-3 bg-blue-600 hover:bg-blue-700 text-white rounded-2xl font-black text-sm transition-all border-b-4 border-blue-800 whitespace-nowrap shrink-0"
                >
                    <Plus className="w-4 h-4" />
                    Nueva Factura
                </button>
                </div>
            </div>

            {showCreateModal && (
                <AdminCreateInvoiceModal
                    onClose={() => setShowCreateModal(false)}
                    onCreated={() => { setShowCreateModal(false); loadInvoices(); }}
                />
            )}

            {/* Invoices Table */}
            <div className="overflow-x-auto rounded-xl border border-slate-100">
                <table className="text-sm text-left" style={{ tableLayout: 'fixed', width: widths.reduce((a, b) => a + b, 0) }}>
                    <colgroup>
                        {widths.map((w, i) => <col key={i} style={{ width: w }} />)}
                    </colgroup>
                    <thead className="text-[10px] text-slate-500 uppercase bg-slate-50 border-b border-slate-100">
                        <tr>
                            {(['Radicado', 'Proveedor', 'Documento', 'Monto', 'Fecha', 'Estado', 'Acciones'] as const).map((label, i) => (
                                <th
                                    key={i}
                                    className={`px-4 py-3 font-black tracking-widest relative select-none overflow-hidden ${label === 'Monto' || label === 'Acciones' ? 'text-right' : ''}`}
                                    style={{ width: widths[i] }}
                                >
                                    <span className="block truncate">{label}</span>
                                    <div
                                        onMouseDown={startResize(i)}
                                        className="absolute right-0 top-0 h-full w-1.5 cursor-col-resize hover:bg-blue-400 transition-colors z-10"
                                    />
                                </th>
                            ))}
                        </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-50">
                            {filteredInvoices.length === 0 ? (
                                <tr>
                                    <td colSpan={7} className="px-6 py-20 text-center">
                                        <div className="flex flex-col items-center gap-3">
                                            <div className="w-16 h-16 bg-gray-50 rounded-full flex items-center justify-center">
                                                <FileText className="w-8 h-8 text-gray-200" />
                                            </div>
                                            <p className="text-gray-400 font-bold uppercase tracking-widest text-xs">No se encontraron registros</p>
                                        </div>
                                    </td>
                                </tr>
                            ) : (
                                filteredInvoices.map((invoice) => {
                                    const statusConfig = STATUS_CONFIG[invoice.status];
                                    const StatusIcon = statusConfig.icon;

                                    return (
                                        <tr key={invoice.id} className="hover:bg-slate-50/60 transition-colors group">
                                            <td className="px-4 py-3.5 font-semibold text-xs overflow-hidden">
                                                <span className="inline-flex text-xs font-black text-blue-600 bg-blue-50 px-2 py-1 rounded-lg border border-blue-100 shadow-sm truncate">
                                                    {invoice.radicado_number || 'SIN RADICAR'}
                                                </span>
                                            </td>
                                            <td className="px-4 py-3.5 font-semibold text-xs overflow-hidden">
                                                <div className="font-bold text-slate-800 truncate" title={invoice.provider?.business_name}>{invoice.provider?.business_name}</div>
                                                <div className="text-[10px] font-bold text-slate-400 uppercase mt-0.5 truncate">
                                                    {invoice.provider?.document_type?.toUpperCase()} {invoice.provider?.document_number}
                                                </div>
                                            </td>
                                            <td className="px-4 py-3.5 font-mono text-xs font-bold text-slate-700 overflow-hidden">
                                                <div className="flex items-center gap-1.5 truncate">
                                                    <FileText className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                                                    <span className="truncate">{invoice.invoice_number}</span>
                                                </div>
                                                <div className="text-[9px] text-slate-400 uppercase font-black truncate">{invoice.invoice_type === 'factura' ? 'Factura' : 'C. Cobro'}</div>
                                            </td>
                                            <td className="px-4 py-3.5 text-right font-mono text-xs text-slate-600 overflow-hidden">
                                                <span className="block truncate">${invoice.amount.toLocaleString('es-CO')}</span>
                                            </td>
                                            <td className="px-4 py-3.5 text-xs text-slate-500 font-medium overflow-hidden">
                                                <span className="block truncate">{new Date(invoice.issue_date).toLocaleDateString('es-CO')}</span>
                                            </td>
                                            <td className="px-4 py-3.5 text-center overflow-hidden">
                                                <div className={`inline-flex items-center gap-1.5 px-2 py-1 ${statusConfig.bg} ${statusConfig.border} border rounded-full shadow-sm truncate`}>
                                                    <StatusIcon className={`w-3 h-3 shrink-0 ${statusConfig.color}`} />
                                                    <span className={`text-[9px] font-black uppercase tracking-wider ${statusConfig.color} truncate`}>
                                                        {statusConfig.label}
                                                    </span>
                                                </div>
                                            </td>
                                            <td className="px-4 py-3.5 text-right">
                                                <div className="flex items-center justify-end gap-1.5">
                                                    <button
                                                        onClick={() => setSelectedInvoice(invoice)}
                                                        className="p-1.5 hover:bg-blue-50 rounded-lg transition-colors text-blue-600"
                                                        title="Gestionar y Revisar"
                                                    >
                                                        <Eye className="w-4 h-4" />
                                                    </button>
                                                    {invoice.document_url && (
                                                        <a
                                                            href={secureDocUrl(invoice.document_url)}
                                                            target="_blank"
                                                            rel="noopener noreferrer"
                                                            className="p-1.5 hover:bg-slate-100 rounded-lg transition-colors text-slate-600"
                                                            title="Ver Soporte PDF"
                                                        >
                                                            <Download className="w-4 h-4" />
                                                        </a>
                                                    )}
                                                </div>
                                            </td>
                                        </tr>
                                    );
                                })
                            )}
                        </tbody>
                    </table>
                </div>

            {/* Update Modal */}
            {selectedInvoice && (
                <div 
                    className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center z-50 p-4 animate-in fade-in duration-300"
                    onClick={() => setSelectedInvoice(null)}
                >
                    <div 
                        className="bg-white rounded-[2.5rem] max-w-2xl w-full max-h-[90vh] overflow-hidden shadow-2xl flex flex-col animate-in zoom-in duration-300"
                        onClick={(e) => e.stopPropagation()}
                    >
                        {/* Modal Header */}
                        <div className="p-10 pb-6 border-b border-gray-100 bg-gray-50/50">
                             <div className="flex items-start justify-between">
                                <div>
                                    <span className="text-xs font-black text-blue-600 bg-white border border-blue-100 px-3 py-1 rounded-full shadow-sm">
                                        RADICADO: {selectedInvoice.radicado_number || 'PENDIENTE'}
                                    </span>
                                    <h2 className="text-3xl font-black text-gray-900 mt-3 italic tracking-tight uppercase">
                                        Revisión de Factura
                                    </h2>
                                    <p className="text-gray-500 font-bold text-sm tracking-widest mt-1">
                                        {selectedInvoice.provider?.business_name.toUpperCase()}
                                    </p>
                                </div>
                                <button 
                                    onClick={() => setSelectedInvoice(null)}
                                    className="p-3 bg-white hover:bg-red-50 text-gray-400 hover:text-red-500 rounded-2xl transition-all border border-gray-100 shadow-sm"
                                >
                                    <XCircle className="w-6 h-6" />
                                </button>
                             </div>
                        </div>

                        <div className="p-10 overflow-y-auto flex-1 space-y-8">
                            {/* Summary Grid */}
                            <div className="grid grid-cols-2 gap-6">
                                <div className="p-6 bg-gray-50 rounded-3xl border border-gray-100">
                                    <div className="text-[10px] font-black text-gray-400 uppercase tracking-widest mb-1">Monto de Factura</div>
                                    <div className="text-3xl font-black text-gray-900">${selectedInvoice.amount.toLocaleString('es-CO')}</div>
                                </div>
                                <div className="p-6 bg-gray-50 rounded-3xl border border-gray-100">
                                    <div className="text-[10px] font-black text-gray-400 uppercase tracking-widest mb-1">Número de Soporte</div>
                                    <div className="text-3xl font-black text-gray-900 italic">#{selectedInvoice.invoice_number}</div>
                                </div>
                            </div>

                            {/* Documentos Adjuntos */}
                            <div className="space-y-4">
                                <label className="text-xs font-black text-gray-400 uppercase tracking-widest flex items-center gap-2">
                                    <FileText className="w-4 h-4" /> Documentos Adjuntos
                                </label>
                                <div className="grid grid-cols-2 gap-3">
                                    {/* Factura / Cuenta de Cobro */}
                                    <a
                                        href={secureDocUrl(selectedInvoice.document_url) || '#'}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className={`p-4 rounded-2xl border flex items-center gap-3 transition-all ${
                                            selectedInvoice.document_url
                                                ? 'bg-blue-50 border-blue-200 hover:bg-blue-100 cursor-pointer'
                                                : 'bg-gray-50 border-gray-200 opacity-50 cursor-not-allowed'
                                        }`}
                                        onClick={(e) => !selectedInvoice.document_url && e.preventDefault()}
                                    >
                                        <div className={`p-2 rounded-xl ${selectedInvoice.document_url ? 'bg-blue-500' : 'bg-gray-300'}`}>
                                            <FileText className="w-5 h-5 text-white" />
                                        </div>
                                        <div className="flex-1 min-w-0">
                                            <div className="font-bold text-gray-900 text-sm truncate">Factura / Cuenta</div>
                                            <div className="text-[10px] font-bold text-gray-400 uppercase">
                                                {selectedInvoice.document_url ? 'Ver documento' : 'No adjunto'}
                                            </div>
                                        </div>
                                        {selectedInvoice.document_url && <ExternalLink className="w-4 h-4 text-blue-500" />}
                                    </a>

                                    {/* Orden de Compra */}
                                    <a
                                        href={secureDocUrl(selectedInvoice.orden_compra_url) || '#'}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className={`p-4 rounded-2xl border flex items-center gap-3 transition-all ${
                                            selectedInvoice.orden_compra_url
                                                ? 'bg-purple-50 border-purple-200 hover:bg-purple-100 cursor-pointer'
                                                : 'bg-gray-50 border-gray-200 opacity-50 cursor-not-allowed'
                                        }`}
                                        onClick={(e) => !selectedInvoice.orden_compra_url && e.preventDefault()}
                                    >
                                        <div className={`p-2 rounded-xl ${selectedInvoice.orden_compra_url ? 'bg-purple-500' : 'bg-gray-300'}`}>
                                            <Truck className="w-5 h-5 text-white" />
                                        </div>
                                        <div className="flex-1 min-w-0">
                                            <div className="font-bold text-gray-900 text-sm truncate">Orden de Compra</div>
                                            <div className="text-[10px] font-bold text-gray-400 uppercase">
                                                {selectedInvoice.orden_compra_url ? 'Ver documento' : 'No adjunto'}
                                            </div>
                                        </div>
                                        {selectedInvoice.orden_compra_url && <ExternalLink className="w-4 h-4 text-purple-500" />}
                                    </a>

                                    {/* Seguridad Social */}
                                    <a
                                        href={secureDocUrl(selectedInvoice.seguridad_social_url) || '#'}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className={`p-4 rounded-2xl border flex items-center gap-3 transition-all ${
                                            selectedInvoice.seguridad_social_url
                                                ? 'bg-green-50 border-green-200 hover:bg-green-100 cursor-pointer'
                                                : 'bg-gray-50 border-gray-200 opacity-50 cursor-not-allowed'
                                        }`}
                                        onClick={(e) => !selectedInvoice.seguridad_social_url && e.preventDefault()}
                                    >
                                        <div className={`p-2 rounded-xl ${selectedInvoice.seguridad_social_url ? 'bg-green-500' : 'bg-gray-300'}`}>
                                            <ShieldCheck className="w-5 h-5 text-white" />
                                        </div>
                                        <div className="flex-1 min-w-0">
                                            <div className="font-bold text-gray-900 text-sm truncate">Seguridad Social</div>
                                            <div className="text-[10px] font-bold text-gray-400 uppercase">
                                                {selectedInvoice.seguridad_social_url ? 'Ver documento' : 'No adjunto'}
                                            </div>
                                        </div>
                                        {selectedInvoice.seguridad_social_url && <ExternalLink className="w-4 h-4 text-green-500" />}
                                    </a>

                                    {/* Release Document */}
                                    <a
                                        href={secureDocUrl(selectedInvoice.release_url) || '#'}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className={`p-4 rounded-2xl border flex items-center gap-3 transition-all ${
                                            selectedInvoice.release_url
                                                ? 'bg-orange-50 border-orange-200 hover:bg-orange-100 cursor-pointer'
                                                : 'bg-gray-50 border-gray-200 opacity-50 cursor-not-allowed'
                                        }`}
                                        onClick={(e) => !selectedInvoice.release_url && e.preventDefault()}
                                    >
                                        <div className={`p-2 rounded-xl ${selectedInvoice.release_url ? 'bg-orange-500' : 'bg-gray-300'}`}>
                                            <FileCheck className="w-5 h-5 text-white" />
                                        </div>
                                        <div className="flex-1 min-w-0">
                                            <div className="font-bold text-gray-900 text-sm truncate">Release Document</div>
                                            <div className="text-[10px] font-bold text-gray-400 uppercase">
                                                {selectedInvoice.release_url ? 'Ver documento' : 'No adjunto'}
                                            </div>
                                        </div>
                                        {selectedInvoice.release_url && <ExternalLink className="w-4 h-4 text-orange-500" />}
                                    </a>
                                </div>
                            </div>

                            {/* Project and Category Allocation */}
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                                <div className="space-y-3">
                                    <label className="text-xs font-black text-gray-400 uppercase tracking-widest flex items-center gap-2">
                                         <TrendingUp className="w-4 h-4" /> Vincular a Proyecto
                                    </label>
                                    <select
                                        className="w-full px-6 py-4 bg-gray-50 border border-transparent rounded-[1.5rem] focus:bg-white focus:ring-4 focus:ring-blue-500/10 focus:border-blue-500 outline-none transition-all font-bold appearance-none"
                                        value={updateData.project_id}
                                        onChange={(e) => setUpdateData({ ...updateData, project_id: e.target.value })}
                                    >
                                        <option value="">Seleccionar Proyecto...</option>
                                        {projects.map(p => (
                                            <option key={p.id} value={p.id}>{p.name} ({p.client})</option>
                                        ))}
                                    </select>
                                </div>
                                <div className="space-y-3">
                                    <label className="text-xs font-black text-gray-400 uppercase tracking-widest flex items-center gap-2">
                                         <DollarSign className="w-4 h-4" /> Categoría de Gasto
                                    </label>
                                    <select
                                        className="w-full px-6 py-4 bg-gray-50 border border-transparent rounded-[1.5rem] focus:bg-white focus:ring-4 focus:ring-blue-500/10 focus:border-blue-500 outline-none transition-all font-bold appearance-none"
                                        value={updateData.categoria}
                                        onChange={(e) => setUpdateData({ ...updateData, categoria: e.target.value })}
                                    >
                                        <option value="">Seleccionar Categoría...</option>
                                        {EXPENSE_CATEGORIES.map(group => (
                                            <optgroup key={group.label} label={group.label}>
                                                {group.options.map(opt => (
                                                    <option key={opt.value} value={opt.value}>
                                                        {opt.label}
                                                    </option>
                                                ))}
                                            </optgroup>
                                        ))}
                                    </select>
                                </div>
                                <div className="space-y-3">
                                    <label className="text-xs font-black text-gray-400 uppercase tracking-widest flex items-center gap-2">
                                         <ShieldCheck className="w-4 h-4" /> Centro de Costo
                                     </label>
                                     <select
                                         className="w-full px-6 py-4 bg-gray-50 border border-transparent rounded-[1.5rem] focus:bg-white focus:ring-4 focus:ring-blue-500/10 focus:border-blue-500 outline-none transition-all font-bold appearance-none"
                                         value={updateData.cost_center}
                                         onChange={(e) => setUpdateData({ ...updateData, cost_center: e.target.value })}
                                     >
                                         <option value="">Seleccionar Centro...</option>
                                         <option value="FUSCIA">FUSCIA</option>
                                         <option value="SOHO">SOHO</option>
                                         <option value="MONICA J">MONICA J</option>
                                         <option value="FONNETA">FONNETA</option>
                                         <option value="CLUB INDOMITAS">CLUB INDOMITAS</option>
                                     </select>
                                </div>
                            </div>

                            {/* Plazo de Pago Adjustment (Admin only editable here) */}
                            <div className="p-6 bg-blue-50 rounded-3xl border border-blue-100 grid grid-cols-1 md:grid-cols-2 gap-6 items-center">
                                <div className="flex items-center gap-4">
                                    <div className="p-3 bg-blue-600 rounded-2xl text-white shadow-lg shadow-blue-500/20">
                                        <Clock className="w-6 h-6" />
                                    </div>
                                    <div>
                                        <div className="text-[10px] font-black text-blue-600 uppercase tracking-widest">Plazo de Pago</div>
                                        <div className="text-xs text-blue-700 font-bold max-w-[180px]">Días para el desembolso, contados desde la radicación en el sistema.</div>
                                    </div>
                                </div>
                                <div className="flex flex-col items-end gap-2">
                                    <div className="flex items-center gap-3 bg-white p-1 rounded-2xl border border-blue-200 shadow-sm">
                                        <input 
                                            type="number"
                                            className="w-20 px-4 py-3 bg-transparent outline-none font-black text-center text-blue-600 text-xl"
                                            value={updateData.plazo_pago}
                                            onChange={(e) => setUpdateData({ ...updateData, plazo_pago: parseInt(e.target.value) || 0 })}
                                        />
                                        <span className="pr-4 text-xs font-black text-blue-600 uppercase tracking-widest border-l border-blue-100 pl-3">Días</span>
                                    </div>
                                    <div className="text-right">
                                        <div className="text-[10px] font-black text-blue-400 uppercase tracking-widest">Fecha Estimada</div>
                                        <div className="text-sm font-black text-blue-600">
                                            {formatLongDateES(paymentDueDateISO(selectedInvoice.created_at, updateData.plazo_pago))}
                                        </div>
                                    </div>
                                </div>
                            </div>

                            {/* Status and Notes */}
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                                <div className="space-y-3">
                                    <label className="text-xs font-black text-gray-400 uppercase tracking-widest">Acción / Estado</label>
                                    <select
                                        className="w-full px-6 py-4 bg-gray-50 border border-transparent rounded-[1.5rem] focus:bg-white focus:ring-4 focus:ring-blue-500/10 focus:border-blue-500 outline-none transition-all font-bold text-gray-900"
                                        value={updateData.status}
                                        onChange={(e) => setUpdateData({ ...updateData, status: e.target.value as InvoiceStatus })}
                                    >
                                        <option value="pendiente">Mantener Pendiente</option>
                                        <option value="en_revision">En Revisión Central</option>
                                        <option value="aprobado">Aprobar para Pago</option>
                                        <option value="devuelto">⚠️ Devolver para Ajustes</option>
                                        <option value="rechazado">❌ Rechazar Definitivamente</option>
                                        <option value="pagado">✅ Marcar como Pagado</option>
                                    </select>
                                </div>
                                {updateData.status === 'pagado' && (
                                    <div className="space-y-3">
                                        <label className="text-xs font-black text-gray-400 uppercase tracking-widest">Fecha Efectiva de Pago</label>
                                        <input
                                            type="date"
                                            className="w-full px-6 py-4 bg-gray-50 border border-transparent rounded-[1.5rem] focus:bg-white focus:ring-4 focus:ring-blue-500/10 focus:border-blue-500 outline-none transition-all font-bold"
                                            value={updateData.payment_date}
                                            onChange={(e) => setUpdateData({ ...updateData, payment_date: e.target.value })}
                                        />
                                    </div>
                                )}
                            </div>

                            <div className="space-y-3">
                                <label className="text-xs font-black text-gray-400 uppercase tracking-widest flex items-center gap-2">
                                    <MessageSquare className="w-4 h-4" /> Observaciones y Retroalimentación
                                </label>
                                <textarea
                                    rows={4}
                                    className="w-full px-6 py-4 bg-gray-50 border border-transparent rounded-[1.5rem] focus:bg-white focus:ring-4 focus:ring-blue-500/10 focus:border-blue-500 outline-none transition-all font-medium resize-none shadow-inner"
                                    placeholder={updateData.status === 'devuelto' ? "Especifica QUÉ debe corregir el proveedor..." : "Notas internas o para el proveedor..."}
                                    value={updateData.admin_notes}
                                    onChange={(e) => setUpdateData({ ...updateData, admin_notes: e.target.value })}
                                />
                            </div>
                        </div>

                        {/* Modal Footer */}
                        <div className="p-10 pt-6 border-t border-gray-100 bg-gray-50/50 flex justify-end gap-4">
                            <button
                                onClick={() => setSelectedInvoice(null)}
                                disabled={isUpdating}
                                className="px-10 py-4 bg-white text-gray-500 rounded-2xl font-black text-sm hover:bg-gray-100 transition-all border border-gray-100 shadow-sm uppercase tracking-widest"
                            >
                                Cancelar
                            </button>
                            <button
                                onClick={handleUpdateStatus}
                                disabled={isUpdating}
                                className={`
                                    px-10 py-4 rounded-2xl font-black text-sm transition-all border-b-4 flex items-center gap-3 uppercase tracking-widest
                                    ${updateData.status === 'devuelto' 
                                        ? 'bg-orange-500 border-orange-700 text-white hover:bg-orange-600' 
                                        : 'bg-blue-600 border-blue-800 text-white hover:bg-blue-700'}
                                `}
                            >
                                {isUpdating ? (
                                    <>
                                        <Loader2 className="w-4 h-4 animate-spin" />
                                        Procesando...
                                    </>
                                ) : (
                                    'Guardar Gestión'
                                )}
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}

