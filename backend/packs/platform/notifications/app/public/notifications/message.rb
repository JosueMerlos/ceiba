module Notifications
  # A rendered message, ready for a channel. Texts are plain (the channel escapes them); `details` is a list of
  # [label, value] rows and `action` a { "label", "url" } button, both optional.
  Message = Data.define(:subject, :title, :intro, :footer_reason, :details, :action, :note, :unsubscribe_url, :contact_line)
end
