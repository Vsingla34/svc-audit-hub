import { useEffect, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { FileText, ExternalLink, Loader2 } from 'lucide-react';

/**
 * The kyc-documents bucket is PRIVATE (created with public: false).
 *
 * Several screens built links by hand as
 *   `${SUPABASE_URL}/storage/v1/object/public/kyc-documents/${path}`
 * or via `getPublicUrl()`, which happily returns a URL without checking whether
 * the bucket is public. On a private bucket both 400/403, so those document
 * links were simply broken — KYC review screens showed a link that never opened.
 *
 * A signed URL is the only thing that works here. It is async, hence a
 * component rather than a helper returning a string.
 */

const SIGNED_URL_TTL_SECONDS = 3600;

function useSignedUrl(path: string | null | undefined) {
    const [url, setUrl] = useState<string | null>(null);
    const [loading, setLoading] = useState(false);

    useEffect(() => {
        let cancelled = false;

        if (!path) {
            setUrl(null);
            return;
        }

        // Legacy rows may already hold a fully-qualified URL.
        if (path.startsWith('http://') || path.startsWith('https://')) {
            setUrl(path);
            return;
        }

        setLoading(true);
        supabase.storage
            .from('kyc-documents')
            .createSignedUrl(path, SIGNED_URL_TTL_SECONDS)
            .then(({ data, error }) => {
                if (cancelled) return;
                if (error) console.error('[SignedDocLink] createSignedUrl failed:', error.message);
                setUrl(data?.signedUrl ?? null);
            })
            .finally(() => {
                if (!cancelled) setLoading(false);
            });

        return () => {
            cancelled = true;
        };
    }, [path]);

    return { url, loading };
}

export function SignedDocLink({
    path,
    label = 'View Document',
    className,
}: {
    path: string | null | undefined;
    label?: string;
    className?: string;
}) {
    const { url, loading } = useSignedUrl(path);

    if (!path) {
        return <span className="text-xs text-muted-foreground italic">Not uploaded</span>;
    }

    if (loading) {
        return (
            <span className="text-xs text-muted-foreground flex items-center gap-1">
                <Loader2 className="h-3 w-3 animate-spin" /> Preparing link…
            </span>
        );
    }

    if (!url) {
        return <span className="text-xs text-destructive italic">Unavailable</span>;
    }

    return (
        <a
            href={url}
            target="_blank"
            rel="noopener noreferrer"
            className={
                className ??
                'text-[#4338CA] hover:underline flex items-center gap-1 text-sm font-medium w-fit'
            }
        >
            <FileText className="h-3.5 w-3.5" /> {label}
            <ExternalLink className="h-3 w-3 opacity-70" />
        </a>
    );
}

export function SignedAvatar({
    path,
    fallback,
    className = 'h-16 w-16 border-2 border-primary/20 shadow-sm',
}: {
    path: string | null | undefined;
    fallback: string;
    className?: string;
}) {
    const { url } = useSignedUrl(path);

    return (
        <Avatar className={className}>
            {url ? <AvatarImage src={url} className="object-cover" /> : null}
            <AvatarFallback className="bg-primary/10 text-primary font-bold text-xl">
                {fallback}
            </AvatarFallback>
        </Avatar>
    );
}