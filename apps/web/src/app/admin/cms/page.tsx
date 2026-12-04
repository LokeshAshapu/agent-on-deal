'use client';

import * as React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Badge, Button, Card, CardContent, CardHeader, CardTitle, Input, Label, Select, Textarea } from '@aod/ui';
import { adminApi } from '@/lib/admin-store';

interface CmsBundle {
  sections: Array<{ id: string; sectionKey: string; title: string; subtitle?: string | null; status: string }>;
  blogs: Array<{ id: string; slug: string; title: string; excerpt: string; status: string }>;
}

export default function AdminCmsPage() {
  const queryClient = useQueryClient();
  const [heroTitle, setHeroTitle] = React.useState('');
  const [heroSubtitle, setHeroSubtitle] = React.useState('');
  const [blogTitle, setBlogTitle] = React.useState('');
  const [blogSlug, setBlogSlug] = React.useState('');
  const [blogExcerpt, setBlogExcerpt] = React.useState('');
  const [blogBody, setBlogBody] = React.useState('');
  const [blogStatus, setBlogStatus] = React.useState('PUBLISHED');
  const [notice, setNotice] = React.useState<string | null>(null);

  const { data } = useQuery({
    queryKey: ['admin-cms-bundle'],
    queryFn: async () => (await adminApi.get<CmsBundle>('/admin/cms/manage')).data,
  });

  React.useEffect(() => {
    const hero = data?.sections.find((s) => s.sectionKey === 'home_hero');
    if (hero && !heroTitle) {
      setHeroTitle(hero.title);
      setHeroSubtitle(hero.subtitle || '');
    }
  }, [data, heroTitle]);

  const updateHeroMut = useMutation({
    mutationFn: async () =>
      adminApi.patch('/admin/cms/sections/home_hero', {
        title: heroTitle,
        subtitle: heroSubtitle,
        status: 'PUBLISHED',
        payloadJson: { ctaPrimaryLabel: 'Explore Properties' },
      }),
    onSuccess: () => {
      setNotice('Homepage hero updated and published.');
      void queryClient.invalidateQueries({ queryKey: ['admin-cms-bundle'] });
    },
  });

  const publishBlogMut = useMutation({
    mutationFn: async () =>
      adminApi.post('/admin/cms/blogs', {
        slug: blogSlug,
        title: blogTitle,
        excerpt: blogExcerpt,
        body: blogBody,
        category: 'MARKET_INSIGHTS',
        status: blogStatus,
      }),
    onSuccess: () => {
      setBlogTitle('');
      setBlogSlug('');
      setBlogExcerpt('');
      setBlogBody('');
      setNotice('CMS insight article saved.');
      void queryClient.invalidateQueries({ queryKey: ['admin-cms-bundle'] });
    },
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-extrabold text-[#101010]">CMS, Homepage Sections & SEO Insights</h1>
        <p className="text-xs text-[#525252]">Update homepage hero copy and publish market guides with draft/preview/scheduled/published states.</p>
      </div>

      {notice && <div className="rounded-lg bg-[#DCFCE7] p-3 text-xs font-semibold text-[#14532D]">{notice}</div>}

      <Card>
        <CardHeader><CardTitle>Homepage Hero Configuration</CardTitle></CardHeader>
        <CardContent>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              updateHeroMut.mutate();
            }}
            className="space-y-3"
          >
            <div>
              <Label>Hero Headline</Label>
              <Input required value={heroTitle} onChange={(e) => setHeroTitle(e.target.value)} />
            </div>
            <div>
              <Label>Hero Subtitle</Label>
              <Input value={heroSubtitle} onChange={(e) => setHeroSubtitle(e.target.value)} />
            </div>
            <Button type="submit" variant="primary" loading={updateHeroMut.isPending}>Publish Homepage Section</Button>
          </form>
        </CardContent>
      </Card>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader><CardTitle>Publish / Update Property Insight Article</CardTitle></CardHeader>
          <CardContent>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                publishBlogMut.mutate();
              }}
              className="space-y-3"
            >
              <div>
                <Label>Article Title</Label>
                <Input required value={blogTitle} onChange={(e) => setBlogTitle(e.target.value)} />
              </div>
              <div>
                <Label>URL Slug</Label>
                <Input required value={blogSlug} onChange={(e) => setBlogSlug(e.target.value)} placeholder="bengaluru-metro-phase-3-impact" />
              </div>
              <div>
                <Label>Status</Label>
                <Select value={blogStatus} onChange={(e) => setBlogStatus(e.target.value)}>
                  <option value="DRAFT">Draft</option>
                  <option value="PREVIEW">Preview</option>
                  <option value="SCHEDULED">Scheduled</option>
                  <option value="PUBLISHED">Published</option>
                </Select>
              </div>
              <div>
                <Label>Excerpt</Label>
                <Input required value={blogExcerpt} onChange={(e) => setBlogExcerpt(e.target.value)} />
              </div>
              <div>
                <Label>Article Content</Label>
                <Textarea required value={blogBody} onChange={(e) => setBlogBody(e.target.value)} />
              </div>
              <Button type="submit" variant="dark" loading={publishBlogMut.isPending}>Save Article</Button>
            </form>
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle>Existing Articles ({(data?.blogs || []).length})</CardTitle></CardHeader>
          <CardContent className="space-y-3 text-xs">
            {(data?.blogs || []).map((b) => (
              <div key={b.id} className="rounded border border-[#E5E5E5] p-3 flex items-center justify-between gap-2">
                <div>
                  <p className="font-bold">{b.title}</p>
                  <p className="text-[#525252]">/{b.slug}</p>
                </div>
                <Badge tone={b.status === 'PUBLISHED' ? 'success' : 'neutral'}>{b.status}</Badge>
              </div>
            ))}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
