import Markdown from 'react-markdown';

export function PolicyMarkdown({ content }) {
  return (
    <div className="min-w-0 break-words text-sm leading-7 [&_a]:text-primary [&_a]:underline [&_blockquote]:border-l-2 [&_blockquote]:pl-4 [&_h1]:font-headline [&_h1]:text-2xl [&_h2]:mt-6 [&_h2]:font-headline [&_h2]:text-xl [&_h3]:mt-4 [&_h3]:font-semibold [&_ol]:list-decimal [&_ol]:pl-6 [&_p]:my-3 [&_pre]:overflow-x-auto [&_strong]:font-semibold [&_ul]:list-disc [&_ul]:pl-6">
      <Markdown skipHtml disallowedElements={['img']}>{content}</Markdown>
    </div>
  );
}
