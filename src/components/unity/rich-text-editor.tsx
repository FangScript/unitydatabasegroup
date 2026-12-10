import { useEffect, useState } from "react";
import { EditorContent, useEditor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import LinkExt from "@tiptap/extension-link";
import ImageExt from "@tiptap/extension-image";
import Placeholder from "@tiptap/extension-placeholder";
import {
  Bold,
  Code2,
  Eye,
  Heading2,
  Heading3,
  Italic,
  Link2,
  List,
  ListOrdered,
  Quote,
  Redo2,
  Undo2,
} from "lucide-react";

export function RichTextEditor({
  value,
  onChange,
  placeholder = "Write your content...",
}: {
  value: string;
  onChange: (html: string) => void;
  placeholder?: string;
}) {
  const [preview, setPreview] = useState(false);

  const editor = useEditor({
    extensions: [
      StarterKit,
      LinkExt.configure({ openOnClick: false }),
      ImageExt,
      Placeholder.configure({ placeholder }),
    ],
    content: value,
    immediatelyRender: false,
    onUpdate: ({ editor: ed }) => {
      onChange(ed.getHTML());
    },
  });

  useEffect(() => {
    if (editor && value !== editor.getHTML()) {
      editor.commands.setContent(value || "", { emitUpdate: false });
    }
  }, [value, editor]);

  const plainText = editor ? editor.getText().trim() : value.replace(/<[^>]+>/g, " ").trim();
  const wordCount = plainText ? plainText.split(/\s+/).length : 0;

  return (
    <div
      style={{
        border: "1px solid var(--border)",
        borderRadius: "10px",
        background: "var(--background)",
        overflow: "hidden",
      }}
    >
      <div
        style={{
          display: "flex",
          flexWrap: "wrap",
          gap: "4px",
          padding: "8px 10px",
          borderBottom: "1px solid var(--border)",
          background: "var(--card)",
          alignItems: "center",
        }}
      >
        <button
          type="button"
          className="icon-button"
          title="Heading 2"
          onClick={() => editor?.chain().focus().toggleHeading({ level: 2 }).run()}
        >
          <Heading2 size={15} />
        </button>
        <button
          type="button"
          className="icon-button"
          title="Heading 3"
          onClick={() => editor?.chain().focus().toggleHeading({ level: 3 }).run()}
        >
          <Heading3 size={15} />
        </button>
        <button
          type="button"
          className="icon-button"
          title="Bold"
          onClick={() => editor?.chain().focus().toggleBold().run()}
        >
          <Bold size={15} />
        </button>
        <button
          type="button"
          className="icon-button"
          title="Italic"
          onClick={() => editor?.chain().focus().toggleItalic().run()}
        >
          <Italic size={15} />
        </button>
        <button
          type="button"
          className="icon-button"
          title="Bullet List"
          onClick={() => editor?.chain().focus().toggleBulletList().run()}
        >
          <List size={15} />
        </button>
        <button
          type="button"
          className="icon-button"
          title="Numbered List"
          onClick={() => editor?.chain().focus().toggleOrderedList().run()}
        >
          <ListOrdered size={15} />
        </button>
        <button
          type="button"
          className="icon-button"
          title="Blockquote"
          onClick={() => editor?.chain().focus().toggleBlockquote().run()}
        >
          <Quote size={15} />
        </button>
        <button
          type="button"
          className="icon-button"
          title="Code Block"
          onClick={() => editor?.chain().focus().toggleCodeBlock().run()}
        >
          <Code2 size={15} />
        </button>
        <button
          type="button"
          className="icon-button"
          title="Insert Link"
          onClick={() => {
            const href = window.prompt("Enter link URL (https://...)");
            if (href) editor?.chain().focus().setLink({ href }).run();
          }}
        >
          <Link2 size={15} />
        </button>
        <button
          type="button"
          className="icon-button"
          title="Undo"
          onClick={() => editor?.chain().focus().undo().run()}
        >
          <Undo2 size={15} />
        </button>
        <button
          type="button"
          className="icon-button"
          title="Redo"
          onClick={() => editor?.chain().focus().redo().run()}
        >
          <Redo2 size={15} />
        </button>
        <span style={{ marginLeft: "auto", fontSize: "11px", color: "var(--muted-foreground)" }}>
          {wordCount} words
        </span>
        <button
          type="button"
          className="icon-button"
          title="Toggle Preview"
          onClick={() => setPreview((p) => !p)}
        >
          <Eye size={15} />
        </button>
      </div>

      {preview ? (
        <div
          style={{ padding: "12px 14px", minHeight: "140px", fontSize: "13px" }}
          dangerouslySetInnerHTML={{ __html: value }}
        />
      ) : (
        <div style={{ padding: "12px 14px", minHeight: "140px", fontSize: "13px" }}>
          <EditorContent editor={editor} />
        </div>
      )}
    </div>
  );
}
