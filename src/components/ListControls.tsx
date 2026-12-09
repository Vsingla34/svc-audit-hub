import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Sheet, SheetContent, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { Search, SlidersHorizontal, ArrowDownWideNarrow } from 'lucide-react';

/** Shared glass-style list controls: search + filters + sort, tabs, and the filter sheet. */

export type SortKey = 'date' | 'pay' | 'new';

export const sortLabel = (k: SortKey) => (k === 'pay' ? 'Highest pay' : k === 'new' ? 'Newest' : 'Soonest');

export function ListToolbar({
    query, onQuery, placeholder, activeFilters, onOpenFilters, sortBy, onSort,
}: {
    query: string;
    onQuery: (v: string) => void;
    placeholder: string;
    activeFilters: number;
    onOpenFilters: () => void;
    sortBy: SortKey;
    onSort: (k: SortKey) => void;
}) {
    return (
        <div className="flex items-center gap-2">
            <div className="relative min-w-0 flex-1">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <Input
                    placeholder={placeholder}
                    value={query}
                    onChange={(e) => onQuery(e.target.value)}
                    className="h-11 rounded-xl border-white/70 bg-white/55 pl-9 shadow-sm backdrop-blur-xl placeholder:text-slate-500"
                />
            </div>
            <Button variant="outline" className="h-11 rounded-xl border-white/70 bg-white/55 px-3 shadow-sm backdrop-blur-xl hover:bg-white/80" onClick={onOpenFilters}>
                <SlidersHorizontal className="h-4 w-4 sm:mr-2" />
                <span className="hidden sm:inline">Filters</span>
                {activeFilters > 0 && <Badge className="ml-2 h-5 bg-indigo-600 px-1.5">{activeFilters}</Badge>}
            </Button>
            <DropdownMenu>
                <DropdownMenuTrigger asChild>
                    <Button variant="outline" className="h-11 rounded-xl border-white/70 bg-white/55 px-3 shadow-sm backdrop-blur-xl hover:bg-white/80">
                        <ArrowDownWideNarrow className="h-4 w-4 sm:mr-2" />
                        <span className="hidden sm:inline">{sortLabel(sortBy)}</span>
                    </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                    <DropdownMenuItem onClick={() => onSort('date')}>Soonest start {sortBy === 'date' && '✓'}</DropdownMenuItem>
                    <DropdownMenuItem onClick={() => onSort('pay')}>Highest pay {sortBy === 'pay' && '✓'}</DropdownMenuItem>
                    <DropdownMenuItem onClick={() => onSort('new')}>Newest posted {sortBy === 'new' && '✓'}</DropdownMenuItem>
                </DropdownMenuContent>
            </DropdownMenu>
        </div>
    );
}

export function GlassTabs<K extends string>({
    tabs, value, onChange,
}: {
    tabs: { key: K; label: string; count: number }[];
    value: K;
    onChange: (k: K) => void;
}) {
    return (
        // Equal-width columns that always fit the screen: no sideways scrolling.
        <div
            className="grid w-full gap-1.5 rounded-2xl border border-white/70 bg-white/45 p-1.5 shadow-sm backdrop-blur-xl"
            style={{ gridTemplateColumns: `repeat(${tabs.length}, minmax(0, 1fr))` }}
        >
            {tabs.map(({ key, label, count }) => (
                <button
                    key={key}
                    onClick={() => onChange(key)}
                    className={`flex min-w-0 flex-col items-center justify-center gap-1 rounded-xl px-1.5 py-2 text-xs font-medium leading-tight transition-all sm:flex-row sm:gap-2 sm:px-3 sm:text-base ${value === key ? 'bg-white/80 text-indigo-700 shadow-md ring-1 ring-white' : 'text-slate-600 hover:bg-white/40'
                        }`}
                >
                    <span className="min-w-0 break-words text-center">{label}</span>
                    <span className={`shrink-0 rounded-full px-2 py-0.5 text-xs ${value === key ? 'bg-indigo-100 text-indigo-700' : 'bg-slate-100 text-slate-500'}`}>
                        {count}
                    </span>
                </button>
            ))}
        </div>
    );
}

export function FilterSheet({
    open, onOpenChange, fields, resultCount, onReset,
}: {
    open: boolean;
    onOpenChange: (o: boolean) => void;
    fields: { label: string; value: string; setValue: (v: string) => void; options: string[]; allLabel: string }[];
    resultCount: number;
    onReset: () => void;
}) {
    return (
        <Sheet open={open} onOpenChange={onOpenChange}>
            <SheetContent side="bottom" className="rounded-t-3xl border-white/60 bg-white/70 backdrop-blur-2xl">
                <SheetHeader><SheetTitle>Filter assignments</SheetTitle></SheetHeader>
                <div className="space-y-4 py-4">
                    {fields.map((f) => (
                        <div key={f.label} className="space-y-1.5">
                            <Label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">{f.label}</Label>
                            <Select value={f.value} onValueChange={f.setValue}>
                                <SelectTrigger><SelectValue placeholder={f.allLabel} /></SelectTrigger>
                                <SelectContent>
                                    <SelectItem value="all">{f.allLabel}</SelectItem>
                                    {f.options.map((o) => <SelectItem key={o} value={o}>{o}</SelectItem>)}
                                </SelectContent>
                            </Select>
                        </div>
                    ))}
                    <div className="flex gap-3 pt-2">
                        <Button variant="outline" className="flex-1" onClick={onReset}>Reset</Button>
                        <Button className="flex-1 bg-indigo-600 hover:bg-indigo-700" onClick={() => onOpenChange(false)}>Show {resultCount}</Button>
                    </div>
                </div>
            </SheetContent>
        </Sheet>
    );
}