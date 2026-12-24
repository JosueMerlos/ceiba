module Backoffice
  # A platform operator. Global, and unrelated to panel users: its own credentials, session and second factor.
  class Staff < ApplicationRecord
    self.table_name = "platform_staff"

    MINIMUM_PASSWORD_LENGTH = 12

    has_secure_password
    encrypts :totp_secret

    has_many :sessions, dependent: :restrict_with_exception
    has_many :backup_codes, dependent: :delete_all

    normalizes :email, with: ->(email) { email.strip.downcase }

    validates :email, presence: true, format: { with: URI::MailTo::EMAIL_REGEXP, allow_blank: true },
      uniqueness: { case_sensitive: false }
    validates :full_name, presence: true
    validates :password, length: { minimum: MINIMUM_PASSWORD_LENGTH }, allow_nil: true

    def totp_enabled? = totp_enabled_at.present?
  end
end
