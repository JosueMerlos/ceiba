module Notifications
  # One consent as other packs see it. The evidence (actor, IP, user agent) never leaves the pack.
  ConsentRecord = Data.define(:id, :purpose, :channel, :source, :notice_version, :granted_at, :revoked_at, :revoke_source) do
    def self.from(consent) = new(**consent.attributes.symbolize_keys.slice(*members))

    def current? = revoked_at.nil?

    # Withdrawn by the customer or the staff: archiving is the business's decision, not a withdrawal of the person's will.
    def withdrawn_by_choice? = !current? && revoke_source != ArchiveHook::SOURCE
  end
end
