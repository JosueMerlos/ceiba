module Access
  module Principal
    # Platform operator on the back-office. It holds no permission of the tenant matrix (it denies every one): what staff
    # may do is decided by the platform controllers, not by memberships.
    class PlatformStaff
      include Principal

      attr_reader :id, :email, :full_name

      def initialize(id:, email:, full_name:)
        @id = id
        @email = email
        @full_name = full_name
      end

      def kind = :platform_staff

      def can?(permission_key, _scope)
        Principal.ensure_registered!(permission_key)
        false
      end
    end
  end
end
