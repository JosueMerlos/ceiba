module Backoffice
  # Who looked at an organization, why and how much, newest first. Constant number of queries per page.
  module SupportGrantHistory
    PAGE_SIZE = 25

    module_function

    def page(organization_id:, viewer_id:, after: nil)
      scope = AccessGrant.where(organization_id:).includes(:staff)
      page = Api::Pagination::Cursor.paginate(scope, limit: PAGE_SIZE, after:, order: { created_at: :desc })
      screens = Audit.support_screens_by_grant(page.records.map(&:id))

      [ page.records.map { row(it, screens.fetch(it.id, 0), viewer_id) }, page.meta ]
    end

    def row(grant, screens_viewed, viewer_id)
      ended_at = [ grant.revoked_at, grant.expires_at ].compact.min
      { id: grant.id, operator: grant.staff.full_name, reason: grant.reason, created_at: grant.created_at.iso8601,
        expires_at: grant.expires_at.iso8601, duration_minutes: ((ended_at - grant.created_at) / 60).round,
        status: grant.status, screens_viewed:, mine: grant.staff_id == viewer_id }
    end
    private_class_method :row
  end
end
