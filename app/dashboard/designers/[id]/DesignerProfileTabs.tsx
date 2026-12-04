'use client'

import React, { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { FaFacebookF, FaInstagram, FaRegStar, FaStar, FaStarHalfAlt } from 'react-icons/fa'
import { FaTiktok, FaXTwitter } from 'react-icons/fa6'
import { AiOutlineArrowUp, AiOutlineArrowDown } from 'react-icons/ai'
import type { IconType } from 'react-icons'
import { useQuery } from '@tanstack/react-query'

import { Button } from '@/components/ui/button'
import {
    Pagination,
    PaginationContent,
    PaginationEllipsis,
    PaginationItem,
    PaginationLink,
    PaginationNext,
    PaginationPrevious,
} from '@/components/ui/pagination'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import ModerationActionButton, { type ModerationActionType } from '../../../components/ModerationAction/ModerationActionButton'
import type { Designer } from '@/app/dashboard/designers/data'
import {
    getDesignerProducts,
    getDesignerOrders,
    getDesignerTransactions,
    rejectDesignerVerification,
    verifyDesigner,
    getDesignerReviews,
    addDesignerNote,
    flagUser,
    suspendUser,
    getActiveOrders,
    reactivateUser,
    banUser,
    unBanUser,
} from '@/lib/api/designers'
import { formatDate } from '@/hooks/designers/useDesigners'
import { removeReview, restoreReview } from '@/lib/api/reports'
import { getPaginationPages, getPaginationRange } from '@/app/utils/pagination'

type DesignerProfileTabsProps = {
    designer: Designer
}

type TabId = 'overview' | 'products' | 'orders' | 'financials' | 'reviews'
type AccountActionTone = 'primary' | 'danger' | 'warning' | 'success' | 'muted'

type AccountAction = {
    label: string
    action: ModerationActionType
    tone: AccountActionTone
    disabled?: boolean
}

const tabs: Array<{ id: TabId; label: string }> = [
    { id: 'overview', label: 'Overview' },
    { id: 'products', label: 'Products' },
    { id: 'orders', label: 'Orders' },
    { id: 'financials', label: 'Financials' },
    { id: 'reviews', label: 'Reviews' },
]

const iconByPlatform: Record<string, { Icon: IconType; className: string; iconClassName?: string }> = {
    IG: { Icon: FaInstagram, className: 'bg-gradient-to-br from-amber-400 via-pink-500 to-fuchsia-600 text-white' },
    TT: { Icon: FaTiktok, className: 'bg-black text-white' },
    X: { Icon: FaXTwitter, className: 'bg-black text-white' },
    FB: { Icon: FaFacebookF, className: 'bg-blue-600 text-white' },
}

const toneClassByAction: Record<AccountActionTone, string> = {
    primary: 'bg-[#1A0089] text-white hover:bg-[#14006b] border-transparent',
    danger: 'bg-red-600 text-white hover:bg-red-700 border-transparent',
    warning: 'border border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100',
    success: 'border border-emerald-300 bg-emerald-50 text-emerald-700 hover:bg-emerald-100',
    muted: 'border border-gray-200 bg-gray-100 text-gray-400 hover:bg-gray-100',
}

const ProductStatusPill = ({ status }: { status: 'Active' | 'Pending review' | 'Rejected' }) => {
    if (status === 'Active') {
        return <span className="inline-flex items-center gap-1 rounded-full bg-green-50 px-3 py-1 text-xs sm:text-sm font-semibold text-green-700">• Active</span>
    }
    if (status === 'Pending review') {
        return <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-3 py-1 text-xs sm:text-sm font-semibold text-amber-700">• Pending review</span>
    }
    return <span className="inline-flex items-center gap-1 rounded-full bg-red-50 px-3 py-1 text-xs sm:text-sm font-semibold text-red-700">• Rejected</span>
}

const OrderStatusPill = ({ status }: { status: 'Delivered' | 'Processing' | 'Cancelled' | 'Awaiting' }) => {
    const styles: Record<string, string> = {
        Delivered: 'bg-green-50 text-green-700',
        Processing: 'bg-blue-50 text-blue-700',
        Cancelled: 'bg-red-50 text-red-700',
        Awaiting: 'bg-purple-50 text-purple-700',
    }

    return <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs sm:text-sm font-semibold ${styles[status]}`}>• {status}</span>
}

function formatDesignerBalance(balance: Designer['balance']): string {
    return typeof balance === 'string' ? balance : balance.totalBalanceFormatted
}

function formatPrice(price: string): string {
    const num = parseInt(price, 10)
    if (isNaN(num)) return '₦0'
    return `₦${num.toLocaleString()}`
}

function formatDateTime(dateString: string): string {
    const date = new Date(dateString)
    return new Intl.DateTimeFormat('en-US', {
        year: 'numeric',
        month: 'long',   // Full month name
        day: 'numeric',
        hour: 'numeric',
        minute: 'numeric',
        hour12: true,    // 12-hour format with AM/PM
    }).format(date)
}

function mapProductStatus(status: 'ACTIVE' | 'PENDING' | 'REJECTED'): 'Active' | 'Pending review' | 'Rejected' {
    if (status === 'ACTIVE') return 'Active'
    if (status === 'PENDING') return 'Pending review'
    return 'Rejected'
}

function mapOrderStatus(status: string): 'Delivered' | 'Processing' | 'Cancelled' | 'Awaiting' {
    const normalizedStatus = status.toUpperCase()
    switch (normalizedStatus) {
        case 'CONFIRMED':
            return 'Processing'
        case 'CANCELLED':
            return 'Cancelled'
        default:
            return 'Awaiting'
    }
}

function mapTransactionType(type: string): string {
    const typeMap: Record<string, string> = {
        SETTLEMENT: 'Settlement',
        WITHDRAWAL: 'Withdrawal',
        REFUND: 'Refund',
        DEBIT: 'Debit',
    }
    return typeMap[type.toUpperCase()] || type
}

function mapTransactionDirection(direction: string): 'Credit' | 'Debit' {
    return direction.toUpperCase() === 'CREDIT' ? 'Credit' : 'Debit'
}

function buildProductCountsString(groupCounts: Record<string, number> | undefined): string {
    if (!groupCounts || Object.keys(groupCounts).length === 0) {
        return ''
    }

    const statusLabels: Record<string, string> = {
        ACTIVE: 'active',
        PENDING: 'pending',
        REJECTED: 'rejected',
    }

    return Object.entries(groupCounts)
        .map(([status, count]) => {
            const label = statusLabels[status] || status.toLowerCase()
            return `${count} ${label}`
        })
        .join(' · ')
}

const OrdersSkeleton = () => (
    <div className="animate-pulse space-y-4">
        {[...Array(4)].map((_, index) => (
            <div key={index} className="h-10 bg-gray-200 rounded-md"></div>
        ))}
    </div>
)

export default function DesignerProfileTabs({ designer }: DesignerProfileTabsProps) {
    const queryClient = useQueryClient()
    const [activeTab, setActiveTab] = useState<TabId>('overview')
    const [noteDraft, setNoteDraft] = useState('')
    const [successMessage, setSuccessMessage] = useState<string | null>(null)
    const [productStatus, setProductStatus] = useState<'ACTIVE' | 'PENDING' | 'REJECTED' | undefined>(undefined)
    const [productPage, setProductPage] = useState(1)
    const productLimit = 10
    const [orderPage, setOrderPage] = useState(1)
    const orderLimit = 10
    const [transactionPage, setTransactionPage] = useState(1)
    const [reviewPage, setReviewPage] = useState(1)
    const transactionLimit = 10
    const reviewLimit = 10
    const hasVerification = designer.verificationStatus !== null
    const rejectedVerificationStatus = designer.verificationStatus === 'REJECTED';

    const productStatusTabs = useMemo(
        () => [
            { label: 'All', value: undefined },
            { label: 'Active', value: 'ACTIVE' as const },
            { label: 'Pending', value: 'PENDING' as const },
            { label: 'Rejected', value: 'REJECTED' as const },
        ],
        []
    )

    // Keep status counts stable across tab switches using an unfiltered query.
    const { data: productsCountsData } = useQuery({
        queryKey: ['designer', 'products-counts', designer.id],
        queryFn: () => getDesignerProducts(designer.id, { page: 1, limit: 1 }),
    })

    // Fetch designer products
    const { data: productsData } = useQuery({
        queryKey: ['designer', 'products', designer.id, productStatus, productPage],
        queryFn: () => getDesignerProducts(designer.id, { page: productPage, limit: productLimit, status: productStatus }),
    })

    const productMeta = productsData?.meta
    const productTotalCount = productMeta?.totalCount ?? 0
    const productPerPage = productMeta?.perPage ?? productLimit //using requested limit as fallback
    const derivedProductPageCount = Math.ceil(productTotalCount / productPerPage)
    const productPageCount = Math.max(derivedProductPageCount, 1)
    // const productPageCount = productMeta?.pageCount ?? 1
    const canPreviousProducts = productPage > 1
    const canNextProducts = productPage < productPageCount

    const { start: productStart, end: productEnd } = getPaginationRange(
        productPage,
        productPerPage,
        productTotalCount,
    );

    const statusCounts = useMemo(() => {
        const groupCounts = productsCountsData?.groupProductCountsByStatus ?? {}
        const active = groupCounts.ACTIVE ?? 0
        const pending = groupCounts.PENDING ?? 0
        const rejected = groupCounts.REJECTED ?? 0
        return {
            all: active + pending + rejected,
            active,
            pending,
            rejected,
        }
    }, [productsCountsData?.groupProductCountsByStatus])

    const productRows = useMemo(
        () => (productsData?.records ?? []).map((product) => ({
            id: product.id,
            product: product.title,
            price: formatPrice(product.price),
            stock: product.quantity,
            sales: product.sold,
            status: mapProductStatus(product.status),
        })),
        [productsData?.records]
    )

    const { data: ordersData, isLoading: isOrdersLoading } = useQuery({
        queryKey: ['designer', 'orders', designer.id, orderPage],
        queryFn: () => getDesignerOrders(designer.id, { page: orderPage, limit: orderLimit }),
    })

    const orderMeta = ordersData?.meta
    const orderTotalCount = orderMeta?.totalCount ?? 0
    // const orderPageCount = orderMeta?.pageCount ?? 1
    const orderPerPage = orderMeta?.perPage ?? orderLimit //using requested limit as fallback
    const derivedorderPageCount = Math.ceil(orderTotalCount / orderPerPage)
    const orderTotalPages = Math.ceil(orderTotalCount / orderPerPage)
    const orderPageCount = Math.max(derivedorderPageCount, 1)

    const canPreviousOrders = orderPage > 1
    const canNextOrders = orderPage < orderTotalPages

    const { start: orderStart, end: orderEnd } = getPaginationRange(
        orderPage,
        orderPerPage,
        orderTotalCount,
    );


    const orderRows = useMemo(() => {
        if (!ordersData) return []

        return ordersData.records.map((order) => {
            const firstItem = order.items?.[0]
            const productTitle = firstItem?.product?.title ?? 'N/A'

            return {
                id: order.identifier,
                product: productTitle,
                client: `${order.client?.firstName ?? ''} ${order.client?.lastName ?? ''}`.trim(),
                amount: formatPrice(order.price),
                date: formatDate(order.createdAt),
                status: mapOrderStatus(order.status),
            }
        })
    }, [ordersData])


    const { data: transactionsData, isLoading: isTransactionsLoading } = useQuery({
        queryKey: ['designer', 'transactions', designer.id, transactionPage],
        queryFn: () => getDesignerTransactions(designer.id, { page: transactionPage, limit: transactionLimit }),
    })

    const { data: reviewsData, isLoading: isReviewLoading } = useQuery({
        queryKey: ['designer', 'reviews', designer.id, reviewPage],
        queryFn: () => getDesignerReviews(designer.id, { page: reviewPage, limit: reviewLimit }),
    })

    const { data: activeOrdersData } = useQuery({
        queryKey: ['designer', 'activeOrders', designer.userId],
        queryFn: () => getActiveOrders(designer.userId),
    })

    const verifyMutation = useMutation({
        mutationFn: () => verifyDesigner(designer.id),
        onSuccess: async () => {
            await queryClient.invalidateQueries({ queryKey: ['designers'] })
            await queryClient.invalidateQueries({ queryKey: ['designer', 'profile', designer.id] })
        },
    })

    const rejectMutation = useMutation({
        mutationFn: (reason: string) => rejectDesignerVerification(designer.id, reason),
        onSuccess: async () => {
            await queryClient.invalidateQueries({ queryKey: ['designers'] })
            await queryClient.invalidateQueries({ queryKey: ['designer', 'profile', designer.id] })
        },
    })

    const addNoteMutation = useMutation({
        mutationFn: (note: string) => addDesignerNote(designer.userId, note),
        onSuccess: async () => {
            setNoteDraft('')
            await queryClient.invalidateQueries({ queryKey: ['designer', 'profile', designer.id] })
        },
    })



    const flagMutation = useMutation({
        mutationFn: (reason: string) =>
            flagUser(designer.userId, reason),
        onSuccess: async () => {
            await queryClient.invalidateQueries({ queryKey: ['designers'] })
            await queryClient.invalidateQueries({ queryKey: ['designer', 'profile', designer.id] })
        },
    })

    const suspendMutation = useMutation({
        mutationFn: (reason: string) => suspendUser(designer.userId, reason),
        onSuccess: async () => {
            await queryClient.invalidateQueries({ queryKey: ['designers'] })
            await queryClient.invalidateQueries({ queryKey: ['designer', 'profile', designer.id] })
        },
    })

    const reactivateMutation = useMutation({
        mutationFn: () => reactivateUser(designer.userId),
        onSuccess: async () => {
            await queryClient.invalidateQueries({ queryKey: ['designers'] })
            await queryClient.invalidateQueries({ queryKey: ['designer', 'profile', designer.id] })
        },
    })

    const banMutation = useMutation({
        mutationFn: (reason: string) => banUser(designer.userId, reason),
        onSuccess: async () => {
            await queryClient.invalidateQueries({ queryKey: ['designers'] })
            await queryClient.invalidateQueries({ queryKey: ['designer', 'profile', designer.id] })
        },
    })

    const unBanMutation = useMutation({
        mutationFn: () => unBanUser(designer.userId),
        onSuccess: async () => {
            await queryClient.invalidateQueries({ queryKey: ['designers'] })
            await queryClient.invalidateQueries({ queryKey: ['designer', 'profile', designer.id] })
        },
    })

    const removeMutation = useMutation({
        mutationFn: (id: number) => removeReview(id),
        onSuccess: async () => {
            await queryClient.invalidateQueries({ queryKey: ['designer', 'reviews', designer.id, reviewPage] })
        },
    })

    const restoreMutation = useMutation({
        mutationFn: (id: number) => restoreReview(id),
        onSuccess: async () => {
            await queryClient.invalidateQueries({ queryKey: ['designer', 'reviews', designer.id, reviewPage] })
        },
    })

    useEffect(() => {
        if (!successMessage) {
            return
        }

        const timeoutId = window.setTimeout(() => {
            setSuccessMessage(null)
        }, 4000)

        return () => window.clearTimeout(timeoutId)
    }, [successMessage])





    const transactionMeta = transactionsData?.meta
    const totalCount = transactionMeta?.totalCount ?? 0
    // const transactionPageCount = transactionMeta?.pageCount ?? 1
    const transactionPerPage = transactionMeta?.perPage ?? transactionLimit // fallback to your requested limit
    const transactionTotalPages = Math.ceil(totalCount / transactionPerPage)
    const derivedTransactionPageCount = Math.ceil(totalCount / transactionPerPage)
    const transactionPageCount = Math.max(derivedTransactionPageCount)

    const canPreviousTransactions = transactionPage > 1
    const canNextTransactions = transactionPage < transactionTotalPages

    const { start: transactionStart, end: transactionEnd } = getPaginationRange(
        transactionPage,
        transactionPerPage,
        totalCount,
    );


    const financialRows = useMemo(() => {
        if (!transactionsData) return [];
        return transactionsData.records.map((transaction) => ({
            id: `transaction-${transaction.id}`,
            date: '', // Will be populated from order/transaction details if available
            description: mapTransactionType(transaction.type),
            type: mapTransactionDirection(transaction.direction),
            amount: `${transaction.direction === 'CREDIT' ? '+' : '-'}₦${parseInt(transaction.amount, 10).toLocaleString()}`,
        }))
    }, [transactionsData])


    const reviewMeta = reviewsData?.meta
    const reviewTotalCount = reviewMeta?.totalCount ?? 0
    // const reviewPageCount = reviewMeta?.pageCount ?? 1
    const derivedReviewPageCount = Math.ceil(reviewTotalCount / reviewLimit)
    const reviewPageCount = Math.max(derivedReviewPageCount)
    const reviewPerPage = reviewLimit // fallback to your requested limit
    const reviewTotalPages = Math.ceil(reviewTotalCount / reviewPerPage)

    const canPreviousReviews = reviewPage > 1
    const canNextReviews = reviewPage < reviewTotalPages

    const { start: reviewStart, end: reviewEnd } = getPaginationRange(
        reviewPage,
        reviewPerPage,
        reviewTotalCount,
    );


    const reviewRows = useMemo(() => {
        if (!reviewsData) return [];
        return reviewsData.records.map((review) => ({
            id: review.id,
            identifier: review.identifier,
            reviewer: `${review.reviewer.firstName} ${review.reviewer.lastName}`,
            product: review.product.title,
            rating: review.rating,
            review: review.description,
            isDeleted: review.isDeleted,
            // type: mapTransactionDirection(review.direction),
            // amount: `${review.direction === 'CREDIT' ? '+' : '-'}₦${parseInt(review.amount, 10).toLocaleString()}`,
        }))
    }, [reviewsData])

    const renderStars = (rating: number) => {
        const stars = [];
        for (let i = 1; i <= 5; i++) {
            if (rating >= i) {
                stars.push(<FaStar key={i} className="text-amber-500 inline" />);
            } else if (rating >= i - 0.5) {
                stars.push(<FaStarHalfAlt key={i} className="text-amber-500 inline" />);
            } else {
                stars.push(<FaRegStar key={i} className="text-amber-500 inline" />);
            }
        }
        return stars;
    };

    // const reviews = useMemo(
    //     () => [
    //         { id: 1, customer: 'Treasure James', product: 'Amara Braided Dress', rating: 5, text: 'Love this dress!' },
    //         { id: 2, customer: 'Aisha Bello', product: 'Amara Braided Dress', rating: 5, text: 'Beautiful craftsmanship' },
    //         { id: 3, customer: 'Mary Smith', product: 'Evening Gown', rating: 4, text: 'Great quality' },
    //     ],
    //     []
    // )

    const accountActions = useMemo<AccountAction[]>(() => {


        // 1. Pending verification → verification actions (not userStatus)
        if (designer.verificationStatus === 'PENDING') {
            return [
                { label: 'Verify account', action: 'verify-account', tone: 'primary' },
                { label: 'Reject application', action: 'reject-application', tone: 'danger' },
                { label: 'Flag this account', action: 'flag-account', tone: 'warning' },
                { label: 'Suspend (verify first)', action: 'suspend-account', tone: 'muted', disabled: true },
            ]
        }

        switch (designer.userStatus) {
            case 'Pending':
                return [
                    { label: 'Verify account', action: 'verify-account', tone: 'primary' },
                    { label: 'Reject application', action: 'reject-application', tone: 'danger' },
                    { label: 'Flag this account', action: 'flag-account', tone: 'warning' },
                    { label: 'Suspend (verify first)', action: 'suspend-account', tone: 'muted', disabled: true },
                ]
            case 'Banned':
                return [
                    { label: 'Reactivate account', action: 'unban-account', tone: 'success' },
                    { label: 'Suspend (already banned)', action: 'suspend-account', tone: 'muted', disabled: true },
                    { label: 'Flag (already banned)', action: 'flag-account', tone: 'muted', disabled: true },
                    { label: 'Verify (resolve ban first)', action: 'verify-account', tone: 'muted', disabled: true },
                ]
            case 'Suspended':
                return [
                    { label: 'Reactivate account', action: 'reactivate-account', tone: 'success' },
                    { label: 'Flag this account', action: 'flag-account', tone: 'warning' },
                    { label: 'Ban account', action: 'ban-account', tone: 'danger' },
                    { label: 'Verify (resolve suspension first)', action: 'verify-account', tone: 'muted', disabled: true },
                ]
            case 'Active':
            case 'Flagged':
            default:
                return [
                    { label: 'Flag this account', action: 'flag-account', tone: 'warning' },
                    { label: 'Suspend account', action: 'suspend-account', tone: 'warning' },
                    { label: 'Ban account', action: 'ban-account', tone: 'danger' },
                    { label: 'Verify (already verified)', action: 'verify-account', tone: 'muted', disabled: true },
                ]
        }
    }, [designer.userStatus, designer.verificationStatus])

    return (
        <section className="space-y-4">
            {successMessage && (
                <div
                    className="fixed right-4 top-4 z-70 max-w-sm rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-semibold text-emerald-800 shadow-lg"
                    role="status"
                    aria-live="polite"
                >
                    {successMessage}
                </div>
            )}

            <div className="overflow-x-auto">
                <div className="inline-flex justify-between w-max min-w-full gap-1 rounded-xl border bg-white p-1 sm:min-w-0" role="tablist" aria-label="Designer profile sections">
                    {tabs.map((tab) => {
                        const isActive = activeTab === tab.id
                        return (
                            <button
                                key={tab.id}
                                role="tab"
                                type="button"
                                aria-selected={isActive}
                                aria-controls={`tab-panel-${tab.id}`}
                                id={`tab-${tab.id}`}
                                onClick={() => setActiveTab(tab.id)}
                                className={`whitespace-nowrap rounded-lg px-2 py-2 cursor-pointer text-xs sm:px-4 sm:text-sm font-semibold transition-colors ${isActive ? 'bg-[#F1EFFF] text-[#1A0089]' : 'text-[#97A0AF] hover:text-[#1A0089]'
                                    }`}
                            >
                                {tab.label}
                            </button>
                        )
                    })}
                </div>
            </div>

            {activeTab === 'overview' && (
                <div id="tab-panel-overview" role="tabpanel" aria-labelledby="tab-overview" className="grid grid-cols-1 gap-4 xl:grid-cols-3">
                    <section className="space-y-4 xl:col-span-2">
                        <div className="overflow-hidden rounded-2xl border bg-white">
                            <div className="border-b px-3 py-3 sm:px-4 font-semibold">Business information</div>
                            <div className="grid grid-cols-1 gap-4 sm:gap-5 p-3 sm:p-4 md:grid-cols-2">
                                <div>
                                    <p className="text-xs uppercase tracking-wide text-muted-foreground">Registered name</p>
                                    <p className="mt-1 font-semibold">{designer.registeredName}</p>
                                </div>
                                <div>
                                    <p className="text-xs uppercase tracking-wide text-muted-foreground">CAC RC number</p>
                                    <p className="mt-1 font-semibold">{designer.cac}</p>
                                </div>
                                <div>
                                    <p className="text-xs uppercase tracking-wide text-muted-foreground">Display name</p>
                                    <p className="mt-1 font-semibold">{designer.displayName}</p>
                                </div>
                                <div>
                                    <p className="text-xs uppercase tracking-wide text-muted-foreground">Business type</p>
                                    <p className="mt-1 font-semibold">{designer.type}</p>
                                </div>
                                <div>
                                    <p className="text-xs uppercase tracking-wide text-muted-foreground">Email</p>
                                    <p className="mt-1 font-semibold">{designer.email}</p>
                                </div>
                                <div>
                                    <p className="text-xs uppercase tracking-wide text-muted-foreground">Member since</p>
                                    <p className="mt-1 font-semibold">{designer.joined}</p>
                                </div>
                                <div className="space-y-3 md:col-span-2">
                                    {designer.socials.map((social) => {
                                        const icon = iconByPlatform[social.platform]
                                        return (
                                            <a key={social.platform + social.handle} href={social.url} className="flex items-center gap-3 text-sm text-[#1A0089] hover:underline break-all">
                                                <span className={`inline-flex h-9 w-9 items-center justify-center rounded-xl text-xs font-bold ${icon?.className ?? 'bg-gray-200 text-gray-700'}`}>
                                                    {icon ? <icon.Icon className={icon.iconClassName ?? 'h-4 w-4'} /> : social.platform}
                                                </span>
                                                {social.handle}
                                            </a>
                                        )
                                    })}
                                </div>
                            </div>
                        </div>

                        <div className="overflow-hidden rounded-2xl border bg-white">
                            <div className="border-b px-3 py-3 sm:px-4 font-semibold">Admin notes</div>
                            <div className="space-y-3 p-3 sm:p-4">
                                {designer.notes.map((note, index) => (
                                    <div key={index} className="rounded-lg border bg-gray-50 p-3">
                                        <p className="text-sm font-medium">{note.text}</p>
                                        <p className="mt-1 text-xs text-muted-foreground">{note.meta}</p>
                                    </div>
                                ))}
                                <textarea
                                    value={noteDraft}
                                    onChange={(event) => setNoteDraft(event.target.value)}
                                    placeholder="Add a note visible to all admins..."
                                    className="h-24 w-full rounded-lg border p-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-[#1A0089]/30"
                                />
                                <Button
                                    className="w-full bg-[#1A0089] hover:bg-[#14006b] cursor-pointer"
                                    onClick={() => {
                                        const trimmedNote = noteDraft.trim()

                                        if (!trimmedNote || addNoteMutation.isPending) {
                                            return
                                        }

                                        addNoteMutation.mutate(trimmedNote)
                                    }}
                                    disabled={!noteDraft.trim() || addNoteMutation.isPending}
                                >
                                    {addNoteMutation.isPending ? 'Saving...' : 'Save note'}
                                </Button>
                            </div>
                        </div>
                    </section>

                    <aside className="space-y-4">
                        <div className="overflow-hidden rounded-2xl border bg-white">
                            <div className="flex items-center justify-between border-b px-3 py-3 sm:px-4">
                                <span className="font-semibold">Balance</span>
                                <button
                                    type="button"
                                    onClick={() => setActiveTab('financials')}
                                    className="text-xs sm:text-sm font-semibold text-[#1A0089] cursor-pointer hover:underline"
                                >
                                    History →
                                </button>
                            </div>
                            <div className="border-b p-3 sm:p-4">
                                <p className="text-sm text-muted-foreground">Current balance</p>
                                <p className="mt-1 text-3xl sm:text-4xl font-bold text-[#1A0089]">{formatDesignerBalance(designer.balance)}</p>
                            </div>
                            <div className="space-y-2 p-3 sm:p-4">
                                {designer.recentMovements.map((movement, index) => (
                                    <div key={index} className="flex items-center justify-between gap-3 rounded-lg bg-gray-50 px-3 py-2 text-sm">
                                        <div className="flex items-center gap-3 min-w-0">
                                            <span className={`inline-flex h-8 w-8 items-center justify-center rounded-md ${movement.kind === 'credit' ? 'bg-green-50 text-green-600' : 'bg-red-50 text-red-600'}`}>
                                                {movement.kind === 'credit' ? <AiOutlineArrowUp className="h-4 w-4" /> : <AiOutlineArrowDown className="h-4 w-4" />}
                                            </span>
                                            <span className="min-w-0 truncate">{movement.label}</span>
                                        </div>
                                        <span className={movement.kind === 'credit' ? 'font-semibold text-green-600' : 'font-semibold text-red-600'}>{movement.amount}</span>
                                    </div>
                                ))}
                            </div>
                        </div>

                        <div className="overflow-hidden rounded-2xl border bg-white">
                            <div className="border-b px-3 py-3 sm:px-4 font-semibold">Flags ({designer.flags.length})</div>
                            <div className="divide-y divide-slate-200">
                                {designer.flags.length === 0 ? (
                                    <p className="p-4 text-sm text-muted-foreground">
                                        No active flags on this account.
                                    </p>
                                ) : (
                                    designer.flags.map((flag, index) => (
                                        <div key={index} className="px-4 py-3 text-sm">
                                            <p className="font-medium text-slate-900">{flag.reason}</p>
                                            <p className="text-xs text-slate-500">
                                                {formatDateTime(flag.createdAt)}
                                            </p>
                                        </div>
                                    ))
                                )}
                            </div>
                        </div>

                        {hasVerification && !rejectedVerificationStatus && (
                            <div className="overflow-hidden rounded-2xl border border-red-200 bg-red-50/30">
                                <div className="border-b border-red-200 px-3 py-3 sm:px-4">
                                    <p className="font-semibold text-red-700">Account actions</p>
                                    <p className="mt-1 text-xs text-red-600">Changes take effect immediately</p>
                                </div>
                                <div className="space-y-2 p-3 sm:p-4">
                                    {accountActions.map((action) => {
                                        const isVerifyAction = action.action === 'verify-account' && !action.disabled
                                        const isRejectAction = action.action === 'reject-application' && !action.disabled
                                        const isSuspendAction = action.action === 'suspend-account' && !action.disabled
                                        const isFlagAction = action.action === 'flag-account' && !action.disabled
                                        const isReactivateAction = action.action === 'reactivate-account' && !action.disabled
                                        const isBanAction = action.action === 'ban-account' && !action.disabled
                                        const isUnBanAction = action.action === 'unban-account' && !action.disabled


                                        return (
                                            <ModerationActionButton
                                                key={action.label}
                                                action={action.action}
                                                subject={`${designer.name} · ${designer.business}`}
                                                buttonLabel={action.label}
                                                activeOrderCount={activeOrdersData}
                                                buttonSize="default"
                                                disabled={action.disabled}
                                                onSuccess={setSuccessMessage}
                                                requireReason={isFlagAction || isSuspendAction || isBanAction}
                                                buttonClassName={`w-full justify-start ${toneClassByAction[action.tone]}`}
                                                onConfirm={
                                                    isVerifyAction
                                                        ? () => verifyMutation.mutateAsync()
                                                        : isRejectAction
                                                            ? (reason: string | undefined) => rejectMutation.mutateAsync(reason ?? '')
                                                            : isFlagAction
                                                                ? (reason?: string) => {
                                                                    if (!reason?.trim()) return
                                                                    return flagMutation.mutateAsync(reason.trim())
                                                                }
                                                                : isSuspendAction
                                                                    ? (reason?: string) => {
                                                                        if (!reason?.trim()) return
                                                                        return suspendMutation.mutateAsync(reason.trim())
                                                                    } : isReactivateAction
                                                                        ? () => reactivateMutation.mutateAsync()
                                                                        : isBanAction
                                                                            ? (reason?: string) => {
                                                                                if (!reason?.trim()) return
                                                                                return banMutation.mutateAsync(reason.trim())
                                                                            }
                                                                            : isUnBanAction
                                                                                ? () => unBanMutation.mutateAsync()
                                                                                :
                                                                                undefined
                                                }
                                            />
                                        )
                                    })}
                                </div>
                            </div>
                        )}
                    </aside>
                </div>
            )}

            {activeTab === 'products' && (
                <div id="tab-panel-products" role="tabpanel" aria-labelledby="tab-products" className="overflow-hidden rounded-2xl border bg-white">
                    <div className="flex flex-row justify-between items-center gap-2 border-b px-3 py-3 sm:px-4 sm:py-4 sm:flex-row sm:items-center">
                        <div>
                            <h3 className="text-base font-semibold">Products ({statusCounts.all || designer.products})</h3>
                            <p className="text-xs sm:text-sm text-muted-foreground">{buildProductCountsString(productsData?.groupProductCountsByStatus)}</p>
                        </div>
                        <Link href="/dashboard/products" className="text-xs sm:text-sm font-semibold text-[#1A0089] hover:underline">View in Products →</Link>
                    </div>

                    <div className="border-b px-3 sm:px-4">
                        <div className="flex items-center gap-2 overflow-x-auto scrollbar-thin w-full mt-4 max-w-[calc(100vw-3rem)] md:max-w-[calc(100vw-10rem)] lg:max-w-full">
                            {productStatusTabs.map((status) => {
                                const isActive = productStatus === status.value
                                const count =
                                    status.value === undefined
                                        ? statusCounts.all
                                        : status.value === 'ACTIVE'
                                            ? statusCounts.active
                                            : status.value === 'PENDING'
                                                ? statusCounts.pending
                                                : statusCounts.rejected
                                const countColor =
                                    status.value === 'ACTIVE'
                                        ? 'text-green-600 bg-green-50 rounded-full px-2 py-0.5'
                                        : status.value === 'PENDING'
                                            ? 'text-amber-600 bg-amber-50 rounded-full px-2 py-0.5'
                                            : status.value === 'REJECTED'
                                                ? 'text-red-600 bg-red-50 rounded-full px-2 py-0.5'
                                                : 'text-slate-600 bg-slate-50 rounded-full px-2 py-0.5'

                                return (
                                    <button
                                        key={status.label}
                                        onClick={() => {
                                            setProductStatus(status.value)
                                            setProductPage(1)
                                        }}
                                        className={`whitespace-nowrap border-b-2 px-3 py-3 text-sm font-semibold transition-colors ${isActive
                                            ? 'border-[#1A0089] text-[#1A0089]'
                                            : 'border-transparent text-[#97A0AF] hover:text-[#1A0089]'
                                            }`}
                                    >
                                        <span>{status.label}</span>
                                        <span className={`ml-1 text-xs font-bold ${countColor}`}>{count}</span>
                                    </button>
                                )
                            })}
                        </div>
                    </div>

                    <div className="overflow-x-auto scrollbar-thin w-full mt-4 max-w-[calc(100vw-3rem)] md:max-w-[calc(100vw-10rem)] lg:max-w-full">
                        <table className="w-full min-w-180 text-left">
                            <thead>
                                <tr className="border-b text-xs uppercase tracking-wide text-muted-foreground">
                                    <th className="sticky left-0 z-10 border-r bg-white px-4 py-3">Product</th>
                                    <th className="px-4 py-3">Price</th>
                                    <th className="px-4 py-3">Stock</th>
                                    <th className="px-4 py-3">Sales</th>
                                    <th className="px-4 py-3">Status</th>
                                    <th className="px-4 py-3">Action</th>
                                </tr>
                            </thead>
                            <tbody>
                                {productRows.map((row) => (
                                    <tr key={row.id} className="group border-b last:border-b-0 hover:bg-muted/40 transition-colors text-xs sm:text-sm">
                                        <td className="sticky left-0 z-10 border-r bg-white px-4 py-4 font-medium group-hover:bg-muted/40 transition-colors">{row.product}</td>
                                        <td className="px-4 py-4">{row.price}</td>
                                        <td className="px-4 py-4">{row.stock}</td>
                                        <td className="px-4 py-4">{row.sales}</td>
                                        <td className="px-4 py-4"><ProductStatusPill status={row.status} /></td>
                                        <td className="px-4 py-4">
                                            {row.status === 'Pending review' ? (
                                                <div className="flex flex-row sm:items-center gap-2">
                                                    <ModerationActionButton
                                                        action="approve-product"
                                                        subject={row.product}
                                                        buttonLabel="Approve"
                                                        buttonSize="sm"
                                                        buttonClassName="bg-[#1A0089] hover:bg-[#14006b]"
                                                    />
                                                    <ModerationActionButton
                                                        action="reject-product"
                                                        subject={row.product}
                                                        buttonLabel="Reject"
                                                        buttonVariant="outline"
                                                        buttonSize="sm"
                                                        buttonClassName="border-red-300 text-red-600 hover:bg-red-50"
                                                        requireReason
                                                    />
                                                    <Link href={`/dashboard/products/${row.id}`}>
                                                        <Button
                                                            size="sm"
                                                            variant="outline"
                                                            className="border-[#B7B1F3] text-[#1A0089] cursor-pointer hover:bg-[#F1EFFF]"
                                                        >
                                                            View
                                                        </Button>
                                                    </Link>
                                                </div>

                                            ) : (
                                                <Link href={`/dashboard/products/${row.id}`}>
                                                    <Button
                                                        size="sm"
                                                        variant="outline"
                                                        className="border-[#B7B1F3] text-[#1A0089] cursor-pointer hover:bg-[#F1EFFF]"
                                                    >
                                                        View
                                                    </Button>
                                                </Link>
                                            )}
                                        </td>
                                    </tr>
                                ))}
                                {productRows.length === 0 && (
                                    <tr>
                                        <td colSpan={6} className="px-4 py-10 text-center text-sm text-muted-foreground">
                                            No products found for this status.
                                        </td>
                                    </tr>
                                )}
                            </tbody>
                        </table>
                    </div>

                    <div className="flex flex-col gap-3 border-t px-3 py-4 sm:px-4 sm:flex-row sm:items-center sm:justify-between">
                        <p className="text-xs sm:text-sm text-muted-foreground font-medium">
                            Showing {productStart} - {productEnd} of {productTotalCount} products
                        </p>

                        <Pagination className="mx-0 w-auto justify-start sm:justify-end">
                            <PaginationContent>
                                <PaginationItem>
                                    <PaginationPrevious
                                        href="#"
                                        onClick={(e) => {
                                            e.preventDefault()
                                            if (canPreviousProducts) {
                                                setProductPage((prev) => prev - 1)
                                            }
                                        }}
                                        className={`text-[#1A0089]! hover:text-[#14006b] border-[#1A00894b] text-xs border-[0.5px] ${!canPreviousProducts ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'}`}
                                        aria-disabled={!canPreviousProducts}
                                    />
                                </PaginationItem>

                                {getPaginationPages(productPage, productPageCount).map(
                                    (page, index) => {
                                        if (page === "...") {
                                            return (
                                                <PaginationItem key={`ellipsis-${index}`}>
                                                    <PaginationEllipsis />
                                                </PaginationItem>
                                            );
                                        }

                                        return (
                                            <PaginationItem key={page}>
                                                <PaginationLink
                                                    href="#"
                                                    isActive={page === productPage}
                                                    onClick={(event) => {
                                                        event.preventDefault();
                                                        setProductPage(page);
                                                    }}
                                                    className={`md:text-xs text-[11px] cursor-pointer ${page === productPage
                                                        ? "bg-[#1A0089] text-white! hover:bg-[#14006b]"
                                                        : "text-[#1A0089]! hover:bg-[#1A0089]/10 hover:text-[#14006b]! border-[#1A00894b] border-[0.5px]"
                                                        }`}
                                                >
                                                    {page}
                                                </PaginationLink>
                                            </PaginationItem>
                                        );
                                    }
                                )}
                                {/* 
                                {Array.from({ length: productPageCount }, (_, i) => i + 1).map((pageNum) => (
                                    <PaginationItem key={pageNum}>
                                        <PaginationLink
                                            href="#"
                                            isActive={pageNum === productPage}
                                            onClick={(e) => {
                                                e.preventDefault()
                                                setProductPage(pageNum)
                                            }}
                                            className={`${pageNum === productPage
                                                ? 'bg-[#1A0089] text-white! hover:bg-[#14006b]'
                                                : 'text-[#1A0089]! hover:bg-[#1A0089]/10 hover:text-[#14006b]! border-[#1A00894b] border-[0.5px]'
                                                } text-xs cursor-pointer`}
                                        >
                                            {pageNum}
                                        </PaginationLink>
                                    </PaginationItem>
                                ))} */}

                                <PaginationItem>
                                    <PaginationNext
                                        href="#"
                                        onClick={(e) => {
                                            e.preventDefault()
                                            if (canNextProducts) {
                                                setProductPage((prev) => prev + 1)
                                            }
                                        }}
                                        className={`text-[#1A0089]! hover:text-[#14006b]! border-[#1A00894b] border-[0.5px] text-xs ${!canNextProducts ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'}`}
                                        aria-disabled={!canNextProducts}
                                    />
                                </PaginationItem>
                            </PaginationContent>
                        </Pagination>
                    </div>
                </div>
            )}

            {activeTab === 'orders' && (
                <div id="tab-panel-orders" role="tabpanel" aria-labelledby="tab-orders" className="overflow-hidden rounded-2xl border bg-white">
                    <div className="border-b px-3 py-3 sm:px-4 sm:py-4">
                        <h3 className="font-semibold">Orders ({ordersData?.meta.totalCount || 0})</h3>
                        <p className="text-xs sm:text-sm text-muted-foreground">All orders through this designer</p>
                    </div>

                    {isOrdersLoading ? (
                        <OrdersSkeleton />
                    ) : (
                        <>
                            <div className="overflow-x-auto scrollbar-thin w-full mt-4 max-w-[calc(100vw-3rem)] md:max-w-[calc(100vw-10rem)] lg:max-w-full">
                                <table className="w-full min-w-190 text-left">
                                    <thead>
                                        <tr className="border-b text-xs uppercase tracking-wide text-muted-foreground">
                                            <th className="sticky left-0 z-10 border-r bg-white px-4 py-3">Order ID</th>
                                            <th className="px-4 py-3">Product</th>
                                            <th className="px-4 py-3">Client</th>
                                            <th className="px-4 py-3">Amount</th>
                                            <th className="px-4 py-3">Date</th>
                                            <th className="px-4 py-3">Status</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {orderRows.map((row) => (
                                            <tr key={row.id} className="group border-b last:border-b-0 hover:bg-muted/40 transition-colors text-xs sm:text-sm">
                                                <td className="sticky left-0 z-10 border-r bg-white px-4 py-4 group-hover:bg-muted/40 transition-colors">
                                                    <span className="rounded-md border bg-gray-50 px-3 py-1 font-mono text-sm">{row.id}</span>
                                                </td>
                                                <td className="px-4 py-4 font-medium">{row.product}</td>
                                                <td className="px-4 py-4">{row.client}</td>
                                                <td className="px-4 py-4">{row.amount}</td>
                                                <td className="px-4 py-4 text-muted-foreground">{row.date}</td>
                                                <td className="px-4 py-4">
                                                    <OrderStatusPill status={row.status as 'Delivered' | 'Processing' | 'Cancelled' | 'Awaiting'} />
                                                </td>
                                            </tr>
                                        ))}
                                        {orderRows.length === 0 && (
                                            <tr>
                                                <td colSpan={6} className="px-4 py-10 text-center text-sm text-muted-foreground">
                                                    No orders found.
                                                </td>
                                            </tr>
                                        )}
                                    </tbody>
                                </table>
                            </div>

                            <div className="flex flex-col gap-3 border-t px-3 py-4 sm:px-4 sm:flex-row sm:items-center sm:justify-between overflow-x-auto scrollbar-thin w-full mt-4 max-w-[calc(100vw-3rem)] md:max-w-[calc(100vw-10rem)] lg:max-w-full">
                                <p className="text-xs sm:text-sm text-muted-foreground font-medium">
                                    Showing {orderStart} - {orderEnd} of {orderMeta?.totalCount ?? 0} orders
                                </p>

                                <Pagination className="mx-0 w-auto justify-start sm:justify-end">
                                    <PaginationContent>
                                        <PaginationItem>
                                            <PaginationPrevious
                                                href="#"
                                                onClick={(e) => {
                                                    e.preventDefault()
                                                    if (canPreviousOrders) {
                                                        setOrderPage((prev) => prev - 1)
                                                    }
                                                }}
                                                className={`text-[#1A0089]! hover:text-[#14006b] border-[#1A00894b] text-xs border-[0.5px] ${!canPreviousOrders ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'}`}
                                                aria-disabled={!canPreviousOrders}
                                            />
                                        </PaginationItem>

                                        {getPaginationPages(orderPage, orderPageCount).map(
                                            (page, index) => {
                                                if (page === "...") {
                                                    return (
                                                        <PaginationItem key={`ellipsis-${index}`}>
                                                            <PaginationEllipsis />
                                                        </PaginationItem>
                                                    );
                                                }

                                                return (
                                                    <PaginationItem key={page}>
                                                        <PaginationLink
                                                            href="#"
                                                            isActive={page === orderPage}
                                                            onClick={(event) => {
                                                                event.preventDefault();
                                                                setOrderPage(page);
                                                            }}
                                                            className={`md:text-xs text-[11px] cursor-pointer ${page === orderPage
                                                                ? "bg-[#1A0089] text-white! hover:bg-[#14006b]"
                                                                : "text-[#1A0089]! hover:bg-[#1A0089]/10 hover:text-[#14006b]! border-[#1A00894b] border-[0.5px]"
                                                                }`}
                                                        >
                                                            {page}
                                                        </PaginationLink>
                                                    </PaginationItem>
                                                );
                                            }
                                        )}

                                        {/* {Array.from({ length: orderTotalPages }, (_, i) => i + 1).map((pageNum) => (
                                            <PaginationItem key={pageNum}>
                                                <PaginationLink
                                                    href="#"
                                                    isActive={pageNum === orderPage}
                                                    onClick={(e) => {
                                                        e.preventDefault()
                                                        setOrderPage(pageNum)
                                                    }}
                                                    className={`${pageNum === orderPage
                                                        ? 'bg-[#1A0089] text-white! hover:bg-[#14006b]'
                                                        : 'text-[#1A0089]! hover:bg-[#1A0089]/10 hover:text-[#14006b]! border-[#1A00894b] border-[0.5px]'
                                                        } text-xs cursor-pointer`}
                                                >
                                                    {pageNum}
                                                </PaginationLink>
                                            </PaginationItem>
                                        ))} */}

                                        <PaginationItem>
                                            <PaginationNext
                                                href="#"
                                                onClick={(e) => {
                                                    e.preventDefault()
                                                    if (canNextOrders) {
                                                        setOrderPage((prev) => prev + 1)
                                                    }
                                                }}
                                                className={`text-[#1A0089]! hover:text-[#14006b]! border-[#1A00894b] border-[0.5px] text-xs ${!canNextOrders ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'}`}
                                                aria-disabled={!canNextOrders}
                                            />
                                        </PaginationItem>
                                    </PaginationContent>
                                </Pagination>
                            </div>
                        </>
                    )}
                </div>
            )}

            {activeTab === 'financials' && (
                <div id="tab-panel-financials" role="tabpanel" aria-labelledby="tab-financials" className="overflow-hidden rounded-2xl border bg-white">
                    <div className="border-b px-3 py-3 sm:px-4 sm:py-4">
                        <h3 className="font-semibold">Financial history</h3>
                        {/* <p className="text-xs sm:text-sm text-muted-foreground">
                            Balance: <span className="font-semibold text-[#1A0089]">₦{transactionsData?.balance ? parseInt(String(transactionsData.balance), 10).toLocaleString() : designer.balance.replace(/[^\d]/g, '')}</span>
                        </p> */}
                        <p className="text-xs sm:text-sm text-muted-foreground">
                            Balance: <span className="font-semibold text-[#1A0089]">
                                {formatDesignerBalance(designer.balance)}
                            </span>
                        </p>
                    </div>

                    {isTransactionsLoading ? (
                        <OrdersSkeleton />
                    ) : (
                        <>
                            <div className="overflow-x-auto scrollbar-thin w-full mt-4 max-w-[calc(100vw-3rem)] md:max-w-[calc(100vw-10rem)] lg:max-w-full">
                                <table className="w-full min-w-170 text-left">
                                    <thead>
                                        <tr className="border-b text-xs uppercase tracking-wide text-muted-foreground">
                                            <th className="sticky left-0 z-10 border-r bg-white px-4 py-3">Date</th>
                                            <th className="px-4 py-3">Description</th>
                                            <th className="px-4 py-3">Type</th>
                                            <th className="px-4 py-3">Amount</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {financialRows.map((row) => (
                                            <tr key={row.id} className="group border-b last:border-b-0 hover:bg-muted/40 transition-colors text-xs sm:text-sm">
                                                <td className="sticky left-0 z-10 border-r bg-white px-4 py-4 text-muted-foreground group-hover:bg-muted/40 transition-colors">{row.date}</td>
                                                <td className="px-4 py-4 font-medium">{row.description}</td>
                                                <td className="px-4 py-4">
                                                    <span className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs sm:text-sm font-semibold ${row.type === 'Credit' ? 'bg-green-50 text-green-700' : 'bg-red-50 text-red-700'}`}>
                                                        • {row.type}
                                                    </span>
                                                </td>
                                                <td className={`px-4 py-4 text-xs sm:text-sm font-bold ${row.type === 'Credit' ? 'text-green-600' : 'text-red-600'}`}>
                                                    {row.amount}
                                                </td>
                                            </tr>
                                        ))}
                                        {financialRows.length === 0 && (
                                            <tr>
                                                <td colSpan={4} className="px-4 py-10 text-center text-sm text-muted-foreground">
                                                    No transactions found.
                                                </td>
                                            </tr>
                                        )}
                                    </tbody>
                                </table>
                            </div>

                            <div className="flex flex-col gap-3 border-t px-3 py-4 sm:px-4 sm:flex-row sm:items-center sm:justify-between overflow-x-auto scrollbar-thin w-full mt-4 max-w-[calc(100vw-3rem)] md:max-w-[calc(100vw-10rem)] lg:max-w-full">
                                <p className="text-xs sm:text-sm text-muted-foreground font-medium">
                                    Showing {transactionStart} - {transactionEnd} of {transactionMeta?.totalCount ?? 0} transactions
                                </p>

                                <Pagination className="mx-0 w-auto justify-start sm:justify-end">
                                    <PaginationContent>
                                        <PaginationItem>
                                            <PaginationPrevious
                                                href="#"
                                                onClick={(e) => {
                                                    e.preventDefault()
                                                    if (canPreviousTransactions) {
                                                        setTransactionPage((prev) => prev - 1)
                                                    }
                                                }}
                                                className={`text-[#1A0089]! hover:text-[#14006b] border-[#1A00894b] text-xs border-[0.5px] ${!canPreviousTransactions ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'}`}
                                                aria-disabled={!canPreviousTransactions}
                                            />
                                        </PaginationItem>

                                        {getPaginationPages(transactionPage, transactionPageCount).map(
                                            (page, index) => {
                                                if (page === "...") {
                                                    return (
                                                        <PaginationItem key={`ellipsis-${index}`}>
                                                            <PaginationEllipsis />
                                                        </PaginationItem>
                                                    );
                                                }

                                                return (
                                                    <PaginationItem key={page}>
                                                        <PaginationLink
                                                            href="#"
                                                            isActive={page === transactionPage}
                                                            onClick={(event) => {
                                                                event.preventDefault();
                                                                setTransactionPage(page);
                                                            }}
                                                            className={`md:text-xs text-[11px] cursor-pointer ${page === transactionPage
                                                                ? "bg-[#1A0089] text-white! hover:bg-[#14006b]"
                                                                : "text-[#1A0089]! hover:bg-[#1A0089]/10 hover:text-[#14006b]! border-[#1A00894b] border-[0.5px]"
                                                                }`}
                                                        >
                                                            {page}
                                                        </PaginationLink>
                                                    </PaginationItem>
                                                );
                                            }
                                        )}

                                        <PaginationItem>
                                            <PaginationNext
                                                href="#"
                                                onClick={(e) => {
                                                    e.preventDefault()
                                                    if (canNextTransactions) {
                                                        setTransactionPage((prev) => prev + 1)
                                                    }
                                                }}
                                                className={`text-[#1A0089]! hover:text-[#14006b]! border-[#1A00894b] border-[0.5px] text-xs ${!canNextTransactions ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'}`}
                                                aria-disabled={!canNextTransactions}
                                            />
                                        </PaginationItem>
                                    </PaginationContent>
                                </Pagination>
                            </div>
                        </>
                    )}
                </div>
            )}

            {activeTab === 'reviews' && (
                <div id="tab-panel-reviews" role="tabpanel" aria-labelledby="tab-reviews" className="overflow-hidden rounded-2xl border bg-white">
                    <div className="border-b px-3 py-3 sm:px-4 sm:py-4">
                        <h3 className="font-semibold">Reviews ({reviewRows.length})</h3>
                        {/* <p className="text-xs sm:text-sm text-muted-foreground">4.9 average rating</p> */}
                    </div>

                    {isReviewLoading ? (
                        <OrdersSkeleton />
                    ) : (
                        <>
                            <div className="overflow-x-auto scrollbar-thin w-full mt-4 max-w-[calc(100vw-3rem)] md:max-w-[calc(100vw-10rem)] lg:max-w-full">
                                <table className="w-full min-w-190 text-left">
                                    <thead>
                                        <tr className="border-b text-xs uppercase tracking-wide text-muted-foreground">
                                            <th className="sticky left-0 z-10 border-r bg-white px-4 py-3">Customer</th>
                                            <th className="px-4 py-3">Product</th>
                                            <th className="px-4 py-3">Rating</th>
                                            <th className="px-4 py-3">Review</th>
                                            <th className="px-4 py-3">Action</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {reviewRows.map((review, index) => (
                                            <tr key={index} className="group border-b last:border-b-0 hover:bg-muted/40 items-center transition-colors text-xs sm:text-sm">
                                                <td className="sticky left-0 z-10 border-r bg-white px-4 py-4 font-medium group-hover:bg-muted/40 transition-colors">{review.reviewer}</td>
                                                <td className="px-4 py-4 text-muted-foreground">{review.product}</td>
                                                {/* <td className="px-4 py-4 text-amber-500">{'★'.repeat(review.rating)}{'☆'.repeat(5 - review.rating)}</td> */}
                                                <td className="px-4 pt-5.5 text-amber-500 flex items-center">
                                                    {renderStars(review.rating)}
                                                    {/* <span className="ml-2 text-xs text-slate-600">{review.rating}/5</span> */}
                                                </td>
                                                <td className="px-4 py-4 italic text-slate-700">&quot;{review.review}&quot;</td>
                                                <td className="px-4 py-4">
                                                    {review.isDeleted ? (
                                                        <ModerationActionButton
                                                            action="restore-review"
                                                            subject={`review #${review.id} - ${review.identifier}`}
                                                            buttonLabel="Restore Review"
                                                            buttonVariant="outline"
                                                            buttonSize="sm"
                                                            buttonClassName="border-slate-200 text-[#52525B] hover:bg-slate-50"
                                                            disabled={restoreMutation.isPending}
                                                            onSuccess={setSuccessMessage}
                                                            onConfirm={() => restoreMutation.mutateAsync(review.id)}
                                                        />
                                                    ) : (
                                                        <ModerationActionButton
                                                            action="remove-review"
                                                            // subject={`review #${review.id}`}
                                                            subject={`review #${review.id} - ${review.identifier}`}
                                                            buttonLabel="Remove"
                                                            buttonVariant="outline"
                                                            buttonSize="sm"
                                                            buttonClassName="border-red-300 text-red-600 hover:bg-red-50"
                                                            disabled={removeMutation.isPending}
                                                            onSuccess={setSuccessMessage}
                                                            onConfirm={() => removeMutation.mutateAsync(review.id)}
                                                        />
                                                    )
                                                    }
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>

                            <div className="flex flex-col gap-3 border-t px-3 py-4 sm:px-4 sm:flex-row sm:items-center sm:justify-between">
                                <p className="text-xs sm:text-sm text-muted-foreground font-medium">
                                    Showing {reviewStart} - {reviewEnd} of {reviewMeta?.totalCount ?? 0} reviews
                                </p>

                                <Pagination className="mx-0 w-auto justify-start sm:justify-end">
                                    <PaginationContent>
                                        <PaginationItem>
                                            <PaginationPrevious
                                                href="#"
                                                onClick={(e) => {
                                                    e.preventDefault()
                                                    if (canPreviousReviews) {
                                                        setReviewPage((prev) => prev - 1)
                                                    }
                                                }}
                                                className={`text-[#1A0089]! hover:text-[#14006b] border-[#1A00894b] text-xs border-[0.5px] ${!canPreviousReviews ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'}`}
                                                aria-disabled={!canPreviousReviews}
                                            />
                                        </PaginationItem>

                                        {getPaginationPages(reviewPage, reviewPageCount).map(
                                            (page, index) => {
                                                if (page === "...") {
                                                    return (
                                                        <PaginationItem key={`ellipsis-${index}`}>
                                                            <PaginationEllipsis />
                                                        </PaginationItem>
                                                    );
                                                }

                                                return (
                                                    <PaginationItem key={page}>
                                                        <PaginationLink
                                                            href="#"
                                                            isActive={page === reviewPage}
                                                            onClick={(event) => {
                                                                event.preventDefault();
                                                                setReviewPage(page);
                                                            }}
                                                            className={`md:text-xs text-[11px] cursor-pointer ${page === reviewPage
                                                                ? "bg-[#1A0089] text-white! hover:bg-[#14006b]"
                                                                : "text-[#1A0089]! hover:bg-[#1A0089]/10 hover:text-[#14006b]! border-[#1A00894b] border-[0.5px]"
                                                                }`}
                                                        >
                                                            {page}
                                                        </PaginationLink>
                                                    </PaginationItem>
                                                );
                                            }
                                        )}

                                        <PaginationItem>
                                            <PaginationNext
                                                href="#"
                                                onClick={(e) => {
                                                    e.preventDefault()
                                                    if (canNextReviews) {
                                                        setReviewPage((prev) => prev + 1)
                                                    }
                                                }}
                                                className={`text-[#1A0089]! hover:text-[#14006b]! border-[#1A00894b] border-[0.5px] text-xs ${!canNextReviews ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'}`}
                                                aria-disabled={!canNextReviews}
                                            />
                                        </PaginationItem>
                                    </PaginationContent>
                                </Pagination>
                            </div>
                        </>
                    )}
                </div>
            )}
        </section>
    )
}
