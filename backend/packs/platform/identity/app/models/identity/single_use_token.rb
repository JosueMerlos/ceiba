module Identity
  # A secret that works once before it expires. Only the digest is stored. The model says in which column it records
  # having been spent.
  module SingleUseToken
    extend ActiveSupport::Concern

    included do
      belongs_to :user
      class_attribute :spent_column, instance_writer: false
      attr_reader :token
    end

    class_methods do
      def issue!(user:, now: Time.current, **attributes)
        token = SecureRandom.urlsafe_base64(32)
        create!(user:, token_digest: Session.digest(token), expires_at: now + self::TTL, **attributes)
          .tap { |record| record.instance_variable_set(:@token, token) }
      end

      def find_active_by_token(token, now: Time.current)
        return if token.blank?

        where(spent_column => nil).where("expires_at > ?", now).find_by(token_digest: Session.digest(token))
      end

      def consume_all_for(user, now: Time.current)
        where(user_id: user.id, spent_column => nil).update_all(spent_column => now, :updated_at => now)
      end
    end

    # True only for the one request that spends it.
    def consume!(now: Time.current)
      self.class.where(:id => id, spent_column => nil).update_all(spent_column => now, :updated_at => now) == 1
    end
  end
end
