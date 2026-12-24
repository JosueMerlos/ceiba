module Backoffice
  # One row is first the single-use handoff code the operator takes to the panel and, once redeemed, the support session.
  # Only digests are stored.
  class SupportSession < ApplicationRecord
    self.table_name = "platform_support_sessions"

    CODE_LIFETIME = 60.seconds

    belongs_to :grant, class_name: "Backoffice::AccessGrant", inverse_of: :support_sessions
    belongs_to :platform_session, class_name: "Backoffice::Session"

    def self.digest(secret) = OpenSSL::Digest::SHA256.hexdigest(secret.to_s)

    # A secret from the client is raw bytes: invalid UTF-8 would raise further down.
    def self.usable?(secret) = secret.is_a?(String) && secret.valid_encoding? && secret.present?

    # Alive as far as the operator goes: an idle or past-its-lifetime back-office session does not cut a support grant
    # short, signing out or deactivating the operator does.
    def operator_present? = platform_session.revoked_at.nil? && grant.staff.active?

    def live?(now = Time.current) = redeemed_at.present? && revoked_at.nil? && grant.current?(now) && operator_present?
  end
end
